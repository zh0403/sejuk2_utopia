import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/auth";
import { logAudit, normalizeOrderRow } from "@/lib/orders-service";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/types";
import { buildAdminDispatchWhatsAppUrl } from "@/lib/whatsapp";
import { validateStatusTransition } from "@/lib/workflow";

const patchOrderSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    technician_id: z.string().uuid("Valid technician ID is required"),
  }),
  z.object({
    action: z.literal("reschedule"),
    reason: z.string().trim().min(3, "Reschedule reason is required"),
    scheduled_for: z.string().datetime().optional(),
  }),
  z.object({
    action: z.literal("transition"),
    to_status: z.enum(ORDER_STATUSES),
    notes: z.string().trim().max(500).optional(),
  }),
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = getSupabaseAdmin();

    const [{ data: orderRow, error: orderErr }, { data: logs, error: logsErr }] =
      await Promise.all([
        supabase
          .from("orders")
          .select(
            `
            *,
            technicians(*),
            service_completions(*),
            job_attachments(*)
          `
          )
          .eq("id", id)
          .single(),
        supabase
          .from("audit_logs")
          .select("*")
          .eq("order_id", id)
          .order("created_at", { ascending: true }),
      ]);

    if (orderErr || !orderRow) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (logsErr) {
      return NextResponse.json(
        { error: `Failed loading audit logs: ${logsErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      order: normalizeOrderRow(orderRow),
      audit_logs: logs ?? [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireActor(request);
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: existing, error: fetchErr } = await supabase
      .from("orders")
      .select("*")
      .eq("id", id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const currentStatus = existing.status as OrderStatus;
    const input = parsed.data;
    const nowIso = new Date().toISOString();

    if (input.action === "assign") {
      if (auth.actor.role !== "Admin") {
        return NextResponse.json(
          { error: "Only Admin can assign or reassign technicians." },
          { status: 403 }
        );
      }

      if (currentStatus !== "New" && currentStatus !== "Assigned") {
        return NextResponse.json(
          {
            error: `Cannot assign technician when order is in "${currentStatus}" status.`,
          },
          { status: 409 }
        );
      }

      const { data: tech, error: techErr } = await supabase
        .from("technicians")
        .select("id, name, phone, branch")
        .eq("id", input.technician_id)
        .eq("active", true)
        .single();

      if (techErr || !tech) {
        return NextResponse.json(
          { error: "Technician not found or inactive." },
          { status: 400 }
        );
      }

      const { data: updated, error: updErr } = await supabase
        .from("orders")
        .update({
          assigned_technician_id: tech.id,
          status: "Assigned",
          assigned_at: nowIso,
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
          { error: `Failed assigning technician: ${updErr?.message}` },
          { status: 500 }
        );
      }

      await logAudit({
        orderId: id,
        actorRole: auth.actor.role,
        actorName: auth.actor.name,
        action:
          currentStatus === "New" ? "STATUS_TRANSITION" : "TECHNICIAN_REASSIGNED",
        fromStatus: currentStatus,
        toStatus: "Assigned",
        metadata: {
          technician_id: tech.id,
          technician_name: tech.name,
        },
      });

      const whatsappDispatchUrl = buildAdminDispatchWhatsAppUrl({
        technicianPhone: tech.phone,
        technicianName: tech.name,
        orderNo: updated.order_no,
        customerName: updated.customer_name,
        customerPhone: updated.customer_phone,
        address: updated.address,
        serviceType: updated.service_type,
        quotedPrice: Number(updated.quoted_price),
        adminNotes: updated.admin_notes,
      });

      return NextResponse.json({
        order: normalizeOrderRow(updated),
        whatsapp_dispatch_url: whatsappDispatchUrl,
      });
    }

    if (input.action === "reschedule") {
      if (auth.actor.role !== "Admin" && auth.actor.role !== "Manager") {
        return NextResponse.json(
          { error: "Only Admin or Manager can reschedule an order." },
          { status: 403 }
        );
      }

      if (["Job Done", "Reviewed", "Closed"].includes(currentStatus)) {
        return NextResponse.json(
          { error: "Completed or closed orders cannot be rescheduled." },
          { status: 409 }
        );
      }

      const nextCount = (existing.reschedule_count ?? 0) + 1;
      const { data: updated, error: updErr } = await supabase
        .from("orders")
        .update({
          is_postponed: true,
          reschedule_count: nextCount,
          reschedule_reason: input.reason,
          ...(input.scheduled_for ? { scheduled_for: input.scheduled_for } : {}),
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
          { error: `Failed rescheduling order: ${updErr?.message}` },
          { status: 500 }
        );
      }

      await logAudit({
        orderId: id,
        actorRole: auth.actor.role,
        actorName: auth.actor.name,
        action: "ORDER_RESCHEDULED",
        fromStatus: currentStatus,
        toStatus: currentStatus,
        metadata: {
          reschedule_count: nextCount,
          reason: input.reason,
          scheduled_for: input.scheduled_for ?? updated.scheduled_for ?? null,
          previous_scheduled_for: existing.scheduled_for ?? null,
        },
      });

      return NextResponse.json({ order: normalizeOrderRow(updated) });
    }

    // action === "transition"
    if (input.to_status === "Job Done") {
      return NextResponse.json(
        {
          error:
            "Use POST /api/orders/[id]/complete to submit completion details and mark a job as Job Done.",
        },
        { status: 400 }
      );
    }

    const check = validateStatusTransition({
      fromStatus: currentStatus,
      toStatus: input.to_status,
      actor: auth.actor,
      assignedTechnicianId: existing.assigned_technician_id,
    });

    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 403 });
    }

    const timestampPatch: Record<string, string> = {};
    if (input.to_status === "In Progress") timestampPatch.started_at = nowIso;
    if (input.to_status === "Reviewed") timestampPatch.reviewed_at = nowIso;
    if (input.to_status === "Closed") timestampPatch.closed_at = nowIso;

    const { data: updated, error: updErr } = await supabase
      .from("orders")
      .update({
        status: input.to_status,
        ...timestampPatch,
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
        { error: `Failed transitioning order: ${updErr?.message}` },
        { status: 500 }
      );
    }

    await logAudit({
      orderId: id,
      actorRole: auth.actor.role,
      actorName: auth.actor.name,
      action: "STATUS_TRANSITION",
      fromStatus: currentStatus,
      toStatus: input.to_status,
      metadata: input.notes ? { notes: input.notes } : {},
    });

    return NextResponse.json({ order: normalizeOrderRow(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
