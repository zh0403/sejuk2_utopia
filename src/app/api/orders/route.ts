import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/auth";
import { roundCurrency } from "@/lib/calculations";
import {
  fetchOrders,
  generateNextOrderNo,
  logAudit,
  normalizeOrderRow,
} from "@/lib/orders-service";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildAdminDispatchWhatsAppUrl } from "@/lib/whatsapp";

const createOrderSchema = z.object({
  customer_name: z.string().trim().min(2, "Customer name is required"),
  customer_phone: z.string().trim().min(7, "Customer phone is required"),
  address: z.string().trim().min(5, "Service address is required"),
  service_type: z.string().trim().min(2, "Service type is required"),
  problem_description: z
    .string()
    .trim()
    .min(3, "Problem description is required"),
  quoted_price: z.coerce
    .number()
    .finite()
    .min(0, "Quoted price must be 0 or greater"),
  assigned_technician_id: z.string().uuid().nullable().optional(),
  admin_notes: z.string().trim().max(1000).nullable().optional(),
  scheduled_for: z.string().datetime().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const technicianId = searchParams.get("technicianId");
    const search = searchParams.get("search");

    const orders = await fetchOrders({ status, technicianId, search });
    return NextResponse.json({ orders });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = requireActor(request, ["Admin"]);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();

    let technician: { id: string; name: string; phone: string; branch: string } | null =
      null;
    if (input.assigned_technician_id) {
      const { data: techRow, error: techErr } = await supabase
        .from("technicians")
        .select("id, name, phone, branch")
        .eq("id", input.assigned_technician_id)
        .eq("active", true)
        .single();

      if (techErr || !techRow) {
        return NextResponse.json(
          { error: "Selected technician not found or inactive." },
          { status: 400 }
        );
      }
      technician = techRow;
    }

    const now = new Date();
    const orderNo = await generateNextOrderNo(now);
    const quotedPrice = roundCurrency(input.quoted_price);
    const initialStatus = technician ? "Assigned" : "New";
    const nowIso = now.toISOString();

    const { data: inserted, error: insertError } = await supabase
      .from("orders")
      .insert({
        order_no: orderNo,
        customer_name: input.customer_name,
        customer_phone: input.customer_phone,
        address: input.address,
        service_type: input.service_type,
        problem_description: input.problem_description,
        quoted_price: quotedPrice,
        assigned_technician_id: technician?.id ?? null,
        status: initialStatus,
        admin_notes: input.admin_notes || null,
        scheduled_for: input.scheduled_for || nowIso,
        assigned_at: technician ? nowIso : null,
      })
      .select(
        `
        *,
        technicians(*),
        service_completions(*),
        job_attachments(*)
      `
      )
      .single();

    if (insertError || !inserted) {
      return NextResponse.json(
        { error: `Failed creating order: ${insertError?.message}` },
        { status: 500 }
      );
    }

    await logAudit({
      orderId: inserted.id,
      actorRole: auth.actor.role,
      actorName: auth.actor.name,
      action: "ORDER_CREATED",
      fromStatus: null,
      toStatus: "New",
      metadata: {
        order_no: orderNo,
        service_type: input.service_type,
        quoted_price: quotedPrice,
      },
    });

    let whatsappDispatchUrl: string | null = null;
    if (technician) {
      await logAudit({
        orderId: inserted.id,
        actorRole: auth.actor.role,
        actorName: auth.actor.name,
        action: "STATUS_TRANSITION",
        fromStatus: "New",
        toStatus: "Assigned",
        metadata: {
          technician_id: technician.id,
          technician_name: technician.name,
        },
      });

      whatsappDispatchUrl = buildAdminDispatchWhatsAppUrl({
        technicianPhone: technician.phone,
        technicianName: technician.name,
        orderNo,
        customerName: input.customer_name,
        customerPhone: input.customer_phone,
        address: input.address,
        serviceType: input.service_type,
        quotedPrice,
        adminNotes: input.admin_notes,
      });
    }

    return NextResponse.json(
      {
        order: normalizeOrderRow(inserted),
        whatsapp_dispatch_url: whatsappDispatchUrl,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
