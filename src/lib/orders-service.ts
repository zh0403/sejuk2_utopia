import { evaluateSupervisorFlags, formatOrderNo } from "./calculations";
import { getMytCompactDate } from "./datetime";
import { getSupabaseAdmin } from "./supabase";
import type {
  JobAttachment,
  Order,
  OrderStatus,
  Role,
  ServiceCompletion,
  Technician,
} from "./types";

export async function generateNextOrderNo(now: Date = new Date()): Promise<string> {
  const supabase = getSupabaseAdmin();
  const prefix = `ORD-${getMytCompactDate(now)}-`;

  const { data, error } = await supabase
    .from("orders")
    .select("order_no")
    .like("order_no", `${prefix}%`)
    .order("order_no", { ascending: false })
    .limit(1);

  if (error) {
    throw new Error(`Failed generating order number: ${error.message}`);
  }

  let nextSeq = 1;
  if (data && data.length > 0) {
    const lastOrderNo = data[0].order_no as string;
    const parts = lastOrderNo.split("-");
    const parsed = Number.parseInt(parts[2] ?? "0", 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }

  return formatOrderNo(nextSeq, now);
}

export async function logAudit(params: {
  orderId: string | null;
  actorRole: Role | "System";
  actorName: string;
  action: string;
  fromStatus?: OrderStatus | null;
  toStatus?: OrderStatus | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("audit_logs").insert({
    order_id: params.orderId,
    actor_role: params.actorRole,
    actor_name: params.actorName,
    action: params.action,
    from_status: params.fromStatus ?? null,
    to_status: params.toStatus ?? null,
    metadata: params.metadata ?? {},
  });

  if (error) {
    console.error("Failed writing audit log:", error.message);
  }
}

interface RawOrderRow extends Omit<Order, "technician" | "completion" | "attachments" | "supervisor_flags"> {
  technicians?: Technician | null;
  service_completions?: ServiceCompletion | ServiceCompletion[] | null;
  job_attachments?: JobAttachment[] | null;
}

export function normalizeOrderRow(row: RawOrderRow): Order {
  const completionRaw = Array.isArray(row.service_completions)
    ? row.service_completions[0] ?? null
    : row.service_completions ?? null;

  const completion: ServiceCompletion | null = completionRaw
    ? {
        ...completionRaw,
        extra_charges: Number(completionRaw.extra_charges),
        final_amount: Number(completionRaw.final_amount),
        payment_amount:
          completionRaw.payment_amount !== null
            ? Number(completionRaw.payment_amount)
            : null,
      }
    : null;

  const attachments = (row.job_attachments ?? []).sort((a, b) =>
    a.created_at.localeCompare(b.created_at)
  );
  const quotedPrice = Number(row.quoted_price);

  const supervisorFlags = evaluateSupervisorFlags({
    status: row.status,
    quotedPrice,
    finalAmount: completion?.final_amount ?? null,
    photoCount: attachments.length,
  });

  return {
    id: row.id,
    order_no: row.order_no,
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    address: row.address,
    service_type: row.service_type,
    problem_description: row.problem_description,
    quoted_price: quotedPrice,
    assigned_technician_id: row.assigned_technician_id,
    status: row.status,
    admin_notes: row.admin_notes,
    is_postponed: row.is_postponed,
    reschedule_count: row.reschedule_count,
    reschedule_reason: row.reschedule_reason,
    scheduled_for: row.scheduled_for,
    assigned_at: row.assigned_at,
    started_at: row.started_at,
    completed_at: row.completed_at,
    reviewed_at: row.reviewed_at,
    closed_at: row.closed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    technician: row.technicians ?? null,
    completion,
    attachments,
    supervisor_flags: supervisorFlags,
  };
}

export async function fetchOrders(filters?: {
  status?: string | null;
  technicianId?: string | null;
  search?: string | null;
}): Promise<Order[]> {
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from("orders")
    .select(
      `
      *,
      technicians(*),
      service_completions(*),
      job_attachments(*)
    `
    )
    .order("created_at", { ascending: false });

  if (filters?.status && filters.status !== "All") {
    query = query.eq("status", filters.status);
  }
  if (filters?.technicianId) {
    query = query.eq("assigned_technician_id", filters.technicianId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed fetching orders: ${error.message}`);
  }

  let orders = ((data ?? []) as RawOrderRow[]).map(normalizeOrderRow);

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    orders = orders.filter(
      (o) =>
        o.order_no.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.customer_phone.toLowerCase().includes(q) ||
        o.address.toLowerCase().includes(q) ||
        o.service_type.toLowerCase().includes(q) ||
        (o.technician?.name.toLowerCase().includes(q) ?? false)
    );
  }

  return orders;
}
