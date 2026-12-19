import { NextResponse } from "next/server";
import { requireActor } from "@/lib/auth";
import {
  MAX_JOB_ATTACHMENTS,
  MAX_RECEIPT_ATTACHMENTS,
  MAX_WORK_PROOF_ATTACHMENTS,
} from "@/lib/calculations";
import { getStorageBucketName, getSupabaseAdmin } from "@/lib/supabase";

const PROOF_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "video/mp4",
  "video/quicktime",
]);

const RECEIPT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
]);

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireActor(request, ["Technician"]);
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const supabase = getSupabaseAdmin();

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, order_no, assigned_technician_id, status")
      .eq("id", id)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (order.assigned_technician_id !== auth.actor.technicianId) {
      return NextResponse.json(
        { error: "Only the assigned technician can upload files for this order." },
        { status: 403 }
      );
    }

    if (!["Assigned", "In Progress"].includes(order.status)) {
      return NextResponse.json(
        {
          error: `Attachments can only be uploaded while job is Assigned or In Progress (current: ${order.status}).`,
        },
        { status: 409 }
      );
    }

    const { data: existingRows, error: countErr } = await supabase
      .from("job_attachments")
      .select("id, attachment_type")
      .eq("order_id", id);

    if (countErr) {
      return NextResponse.json(
        { error: `Failed checking existing attachments: ${countErr.message}` },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const rawFiles = formData.getAll("files");
    const files = rawFiles.filter((f): f is File => f instanceof File && f.size > 0);
    const attachmentTypeRaw = formData.get("attachment_type");
    const attachmentType =
      attachmentTypeRaw === "receipt" ? "receipt" : "work_proof";

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one file to upload." },
        { status: 400 }
      );
    }

    const existingList = existingRows ?? [];
    const currentCount = existingList.length;
    const categoryCount = existingList.filter(
      (r) => r.attachment_type === attachmentType
    ).length;
    const categoryMax =
      attachmentType === "receipt"
        ? MAX_RECEIPT_ATTACHMENTS
        : MAX_WORK_PROOF_ATTACHMENTS;
    const categoryLabel =
      attachmentType === "receipt"
        ? "payment/parts receipt"
        : "work proof (image/video)";

    if (categoryCount + files.length > categoryMax) {
      return NextResponse.json(
        {
          error: `Maximum of ${categoryMax} ${categoryLabel} files allowed per order (currently ${categoryCount}).`,
        },
        { status: 400 }
      );
    }

    if (currentCount + files.length > MAX_JOB_ATTACHMENTS) {
      return NextResponse.json(
        {
          error: `Maximum of ${MAX_JOB_ATTACHMENTS} attachments allowed per order (currently ${currentCount}).`,
        },
        { status: 400 }
      );
    }

    const allowedSet =
      attachmentType === "receipt" ? RECEIPT_MIME_TYPES : PROOF_MIME_TYPES;
    const allowedHint =
      attachmentType === "receipt"
        ? "JPEG, PNG, WebP, HEIC, or PDF"
        : "JPEG, PNG, WebP, HEIC, MP4, or MOV";

    for (const file of files) {
      if (!allowedSet.has(file.type)) {
        return NextResponse.json(
          {
            error: `Unsupported file type "${file.type || "unknown"}" for ${file.name}. Allowed for ${categoryLabel}: ${allowedHint}.`,
          },
          { status: 400 }
        );
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          { error: `File ${file.name} exceeds the 20 MB limit.` },
          { status: 400 }
        );
      }
    }

    const bucket = getStorageBucketName();
    const uploadedRecords = [];

    for (const file of files) {
      const safeName = sanitizeFilename(file.name);
      const storagePath = `orders/${order.order_no}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}-${safeName}`;

      const buffer = Buffer.from(await file.arrayBuffer());
      const { error: uploadErr } = await supabase.storage
        .from(bucket)
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json(
          { error: `Storage upload failed for ${file.name}: ${uploadErr.message}` },
          { status: 500 }
        );
      }

      const { data: pubData } = supabase.storage
        .from(bucket)
        .getPublicUrl(storagePath);

      const { data: inserted, error: dbErr } = await supabase
        .from("job_attachments")
        .insert({
          order_id: id,
          file_name: file.name,
          file_path: storagePath,
          public_url: pubData.publicUrl,
          mime_type: file.type,
          file_size_bytes: file.size,
          attachment_type: attachmentType,
          uploaded_by: auth.actor.name,
        })
        .select("*")
        .single();

      if (dbErr || !inserted) {
        return NextResponse.json(
          { error: `Failed saving attachment record: ${dbErr?.message}` },
          { status: 500 }
        );
      }

      uploadedRecords.push(inserted);
    }

    return NextResponse.json(
      { attachments: uploadedRecords },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireActor(request, ["Technician"]);
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const attachmentId = searchParams.get("attachmentId");
    if (!attachmentId) {
      return NextResponse.json(
        { error: "attachmentId query parameter is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, assigned_technician_id, status")
      .eq("id", id)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (order.assigned_technician_id !== auth.actor.technicianId) {
      return NextResponse.json(
        { error: "Only the assigned technician can remove attachments." },
        { status: 403 }
      );
    }

    if (!["Assigned", "In Progress"].includes(order.status)) {
      return NextResponse.json(
        { error: "Cannot delete attachments after job completion." },
        { status: 409 }
      );
    }

    const { data: attachment, error: attErr } = await supabase
      .from("job_attachments")
      .select("id, file_path")
      .eq("id", attachmentId)
      .eq("order_id", id)
      .single();

    if (attErr || !attachment) {
      return NextResponse.json(
        { error: "Attachment not found." },
        { status: 404 }
      );
    }

    const bucket = getStorageBucketName();
    await supabase.storage.from(bucket).remove([attachment.file_path]);

    const { error: delErr } = await supabase
      .from("job_attachments")
      .delete()
      .eq("id", attachmentId);

    if (delErr) {
      return NextResponse.json(
        { error: `Failed deleting attachment: ${delErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
