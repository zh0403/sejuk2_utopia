import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/auth";
import {
  calculateFinalAmount,
  evaluateSupervisorFlags,
  roundCurrency,
} from "@/lib/calculations";
import { logAudit, normalizeOrderRow } from "@/lib/orders-service";
import { getSupabaseAdmin } from "@/lib/supabase";
import { PAYMENT_METHODS, type OrderStatus } from "@/lib/types";
import { buildCustomerFeedbackWhatsAppUrl } from "@/lib/whatsapp";
import { validateStatusTransition } from "@/lib/workflow";

const completeJobSchema = z.object({
  work_done: z.string().trim().min(3, "Work done summary is required"),
  extra_charges: z.coerce
    .number()
    .finite()
    .min(0, "Extra charges cannot be negative")
    .default(0),
  remarks: z.string().trim().max(1000).nullable().optional(),
  payment_received: z.boolean().default(false),
  payment_amount: z.coerce.number().finite().min(0).nullable().optional(),
  payment_method: z.enum(PAYMENT_METHODS).nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireActor(request, ["Technician"]);
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = completeJobSchema.safeParse(body);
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

    const { data: existing, error: fetchErr } = await supabase
      .from("orders")
      .select(
        `
        *,
        technicians(*),
        job_attachments(*)
      `
      )
      .eq("id", id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const currentStatus = existing.status as OrderStatus;
    const transitionCheck = validateStatusTransition({
      fromStatus: currentStatus,
      toStatus: "Job Done",
      actor: auth.actor,
      assignedTechnicianId: existing.assigned_technician_id,
    });

    if (!transitionCheck.allowed) {
      return NextResponse.json(
        { error: transitionCheck.reason },
        { status: 403 }
      );
    }

    // Authoritative server-side calculation (ignores any client-submitted final_amount)
    const quotedPrice = Number(existing.quoted_price);
    const extraCharges = roundCurrency(input.extra_charges);
    const finalAmount = calculateFinalAmount(quotedPrice, extraCharges);

    const nowIso = new Date().toISOString();
    const techName = existing.technicians?.name || auth.actor.name;

    // Module 3: Generate pre-filled WhatsApp feedback link for customer
    const whatsappFeedbackUrl = buildCustomerFeedbackWhatsAppUrl({
      customerPhone: existing.customer_phone,
      customerName: existing.customer_name,
      orderNo: existing.order_no,
      technicianName: techName,
      completedAt: nowIso,
    });

    const paymentAmount = input.payment_received
      ? roundCurrency(input.payment_amount ?? finalAmount)
      : null;
    const paymentMethod = input.payment_received
      ? input.payment_method ?? "Cash"
      : null;

    const { error: compErr } = await supabase
      .from("service_completions")
      .insert({
        order_id: id,
        technician_id: existing.assigned_technician_id,
        work_done: input.work_done,
        extra_charges: extraCharges,
        final_amount: finalAmount,
        remarks: input.remarks || null,
        payment_received: input.payment_received,
        payment_amount: paymentAmount,
        payment_method: paymentMethod,
        whatsapp_feedback_url: whatsappFeedbackUrl,
        completed_at: nowIso,
      });

    if (compErr) {
      return NextResponse.json(
        { error: `Failed saving service completion: ${compErr.message}` },
        { status: 500 }
      );
    }

    const { data: updated, error: updErr } = await supabase
      .from("orders")
      .update({
        status: "Job Done",
        completed_at: nowIso,
      })
      .eq("id", id)
      .select(
        `
        *,
        technicians(*),
        service_completions(*),
        job_attachments(*)
      `
      )
      .single();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: `Failed updating order status: ${updErr?.message}` },
        { status: 500 }
      );
    }

    const photoCount = (updated.job_attachments ?? []).length;
    const supervisorFlags = evaluateSupervisorFlags({
      status: "Job Done",
      quotedPrice,
      finalAmount,
      photoCount,
    });

    // Audit 1: Technician completed job
    await logAudit({
      orderId: id,
      actorRole: "Technician",
      actorName: techName,
      action: "JOB_COMPLETED",
      fromStatus: "In Progress",
      toStatus: "Job Done",
      metadata: {
        quoted_price: quotedPrice,
        extra_charges: extraCharges,
        final_amount: finalAmount,
        photo_count: photoCount,
        payment_received: input.payment_received,
        payment_method: paymentMethod,
        supervisor_flag_codes: supervisorFlags.map((f) => f.code),
      },
    });

    // Audit 2 (Module 3): Manager / Accounts review notification trigger
    await logAudit({
      orderId: id,
      actorRole: "System",
      actorName: "Workflow Trigger",
      action: "MANAGER_NOTIFIED",
      fromStatus: "Job Done",
      toStatus: "Job Done",
      metadata: {
        whatsapp_feedback_url: whatsappFeedbackUrl,
        channel: "manager_review_queue",
        flagged: supervisorFlags.length > 0,
        flags: supervisorFlags.map((f) => f.code),
      },
    });

    return NextResponse.json({
      order: normalizeOrderRow(updated),
      whatsapp_feedback_url: whatsappFeedbackUrl,
      manager_notified: true,
      supervisor_flags: supervisorFlags,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
