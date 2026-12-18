import { roundCurrency } from "@/lib/calculations";
import {
  formatMytDateTime,
  fromMytParts,
  getMytDateString,
  getMytRange,
  type TimeRangeKey,
} from "@/lib/datetime";
import { fetchOrders } from "@/lib/orders-service";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  ORDER_STATUSES,
  type Order,
  type OrderStatus,
  type Technician,
} from "@/lib/types";

const COMPLETED_STATUSES = new Set<OrderStatus>([
  "Job Done",
  "Reviewed",
  "Closed",
]);
const MAX_RETURNED_ROWS = 20;

export interface OpsDataProvider {
  getTechnicians: () => Promise<Technician[]>;
  getOrders: (filters?: {
    status?: string | null;
    technicianId?: string | null;
  }) => Promise<Order[]>;
}

export const defaultOpsDataProvider: OpsDataProvider = {
  async getTechnicians() {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("technicians")
      .select("*")
      .eq("active", true)
      .order("name", { ascending: true });
    if (error) throw new Error(`Failed loading technicians: ${error.message}`);
    return (data ?? []) as Technician[];
  },
  async getOrders(filters) {
    return fetchOrders(filters);
  },
};

function isInWindow(
  iso: string | null,
  startIso: string,
  endIso: string
): boolean {
  if (!iso) return false;
  const ms = new Date(iso).getTime();
  return ms >= new Date(startIso).getTime() && ms <= new Date(endIso).getTime();
}

function normalizeTimeRange(raw: unknown): TimeRangeKey {
  const val = String(raw ?? "this_week") as TimeRangeKey;
  return ["today", "this_week", "last_week", "all_time"].includes(val)
    ? val
    : "this_week";
}

// ---------------------------------------------------------------------------
// 1. Deterministic Tool: get_technician_completed_jobs
// ---------------------------------------------------------------------------
export async function getTechnicianCompletedJobs(
  params: { technician_name: string; time_range: TimeRangeKey },
  provider: OpsDataProvider = defaultOpsDataProvider,
  now: Date = new Date()
): Promise<Record<string, unknown>> {
  const techName = params.technician_name.trim();
  const range = normalizeTimeRange(params.time_range);

  const technicians = await provider.getTechnicians();
  const matchedTech = technicians.find(
    (t) => t.name.toLowerCase() === techName.toLowerCase()
  );
  if (!matchedTech) {
    return {
      found: false,
      message: `Technician "${techName}" not found. Known technicians: ${technicians
        .map((t) => t.name)
        .join(", ")}.`,
    };
  }

  const orders = await provider.getOrders({ technicianId: matchedTech.id });
  const window = range === "all_time" ? null : getMytRange(range, now);

  const matched = orders
    .filter((o) => {
      if (!COMPLETED_STATUSES.has(o.status)) return false;
      if (!window) return true;
      const ts = o.completed_at ?? o.completion?.completed_at ?? null;
      return isInWindow(ts, window.startIso, window.endIso);
    })
    .slice(0, MAX_RETURNED_ROWS);

  const totalAmount = roundCurrency(
    matched.reduce(
      (sum, o) => sum + (o.completion?.final_amount ?? o.quoted_price),
      0
    )
  );

  return {
    found: true,
    technician: matchedTech.name,
    branch: matchedTech.branch,
    time_range: range,
    window_myt: window
      ? `${window.startDateMyt} to ${window.endDateMyt}`
      : "All time",
    total_completed: matched.length,
    total_amount_rm: totalAmount,
    jobs: matched.map((o) => ({
      order_no: o.order_no,
      service_type: o.service_type,
      customer_name: o.customer_name,
      status: o.status,
      quoted_price_rm: o.quoted_price,
      final_amount_rm: o.completion?.final_amount ?? o.quoted_price,
      photo_count: o.attachments?.length ?? 0,
      completed_at_myt: o.completed_at ? formatMytDateTime(o.completed_at) : null,
    })),
  };
}

// ---------------------------------------------------------------------------
// 2. Deterministic Tool: get_technician_leaderboard
// ---------------------------------------------------------------------------
export async function getTechnicianLeaderboard(
  params: { time_range: TimeRangeKey },
  provider: OpsDataProvider = defaultOpsDataProvider,
  now: Date = new Date()
): Promise<Record<string, unknown>> {
  const range = normalizeTimeRange(params.time_range);
  const [technicians, orders] = await Promise.all([
    provider.getTechnicians(),
    provider.getOrders(),
  ]);
  const window = range === "all_time" ? null : getMytRange(range, now);

  const completed = orders.filter((o) => {
    if (!COMPLETED_STATUSES.has(o.status)) return false;
    if (!window) return true;
    const ts = o.completed_at ?? o.completion?.completed_at ?? null;
    return isInWindow(ts, window.startIso, window.endIso);
  });

  const ranking = technicians
    .map((tech) => {
      const techJobs = completed.filter(
        (o) => o.assigned_technician_id === tech.id
      );
      const activeAssigned = orders.filter(
        (o) =>
          o.assigned_technician_id === tech.id &&
          (o.status === "Assigned" || o.status === "In Progress")
      ).length;
      const totalAmount = roundCurrency(
        techJobs.reduce(
          (sum, o) => sum + (o.completion?.final_amount ?? o.quoted_price),
          0
        )
      );
      const postponed = orders.filter(
        (o) => o.assigned_technician_id === tech.id && o.is_postponed
      ).length;

      return {
        technician: tech.name,
        branch: tech.branch,
        jobs_completed: techJobs.length,
        active_open_jobs: activeAssigned,
        total_revenue_rm: totalAmount,
        postponed_orders: postponed,
      };
    })
    .sort((a, b) => {
      if (b.jobs_completed !== a.jobs_completed) {
        return b.jobs_completed - a.jobs_completed;
      }
      return b.total_revenue_rm - a.total_revenue_rm;
    });

  const teamAvgCompleted =
    ranking.length > 0
      ? roundCurrency(
          ranking.reduce((s, r) => s + r.jobs_completed, 0) / ranking.length
        )
      : 0;

  return {
    time_range: range,
    window_myt: window
      ? `${window.startDateMyt} to ${window.endDateMyt}`
      : "All time",
    team_average_completed: teamAvgCompleted,
    leaderboard: ranking,
  };
}

// ---------------------------------------------------------------------------
// 3. Deterministic Tool: get_daily_summary
// ---------------------------------------------------------------------------
export async function getDailySummary(
  params: { date_myt?: string },
  provider: OpsDataProvider = defaultOpsDataProvider,
  now: Date = new Date()
): Promise<Record<string, unknown>> {
  const dateStr =
    typeof params.date_myt === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.date_myt)
      ? params.date_myt
      : getMytDateString(now);

  const [y, m, d] = dateStr.split("-").map(Number);
  const startIso = fromMytParts(y, m, d, 0, 0, 0, 0).toISOString();
  const endIso = fromMytParts(y, m, d, 23, 59, 59, 999).toISOString();

  const orders = await provider.getOrders();
  const completedOnDate = orders
    .filter((o) => {
      if (!COMPLETED_STATUSES.has(o.status)) return false;
      const ts = o.completed_at ?? o.completion?.completed_at ?? null;
      return isInWindow(ts, startIso, endIso);
    })
    .slice(0, MAX_RETURNED_ROWS);

  const revenue = roundCurrency(
    completedOnDate.reduce(
      (sum, o) => sum + (o.completion?.final_amount ?? o.quoted_price),
      0
    )
  );

  return {
    date_myt: dateStr,
    completed_count: completedOnDate.length,
    total_revenue_rm: revenue,
    completed_jobs: completedOnDate.map((o) => ({
      order_no: o.order_no,
      service_type: o.service_type,
      technician: o.technician?.name ?? "Unassigned",
      customer_name: o.customer_name,
      final_amount_rm: o.completion?.final_amount ?? o.quoted_price,
      completed_at_myt: o.completed_at ? formatMytDateTime(o.completed_at) : null,
    })),
  };
}

// ---------------------------------------------------------------------------
// 4. Deterministic Tool: get_flagged_orders
// ---------------------------------------------------------------------------
export async function getFlaggedOrders(
  params: { flag_type?: string },
  provider: OpsDataProvider = defaultOpsDataProvider
): Promise<Record<string, unknown>> {
  const flagType = params.flag_type ?? "all";
  const orders = await provider.getOrders();

  const flagged = orders
    .filter((o) => {
      if (!COMPLETED_STATUSES.has(o.status)) return false;
      const flags = o.supervisor_flags ?? [];
      if (flags.length === 0) return false;
      if (flagType === "all") return true;
      return flags.some((f) => f.code === flagType);
    })
    .slice(0, MAX_RETURNED_ROWS);

  return {
    flag_filter: flagType,
    flagged_count: flagged.length,
    orders: flagged.map((o) => ({
      order_no: o.order_no,
      status: o.status,
      technician: o.technician?.name ?? "Unassigned",
      customer_name: o.customer_name,
      service_type: o.service_type,
      quoted_price_rm: o.quoted_price,
      final_amount_rm: o.completion?.final_amount ?? o.quoted_price,
      photo_count: o.attachments?.length ?? 0,
      flags: (o.supervisor_flags ?? []).map((f) => ({
        code: f.code,
        message: f.message,
      })),
    })),
  };
}

// ---------------------------------------------------------------------------
// 5. Deterministic Tool: get_orders_by_status
// ---------------------------------------------------------------------------
export async function getOrdersByStatus(
  params: { status: string; postponed_only?: boolean },
  provider: OpsDataProvider = defaultOpsDataProvider
): Promise<Record<string, unknown>> {
  const status = params.status as OrderStatus;
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
    return {
      error: `Invalid status "${status}". Valid statuses: ${ORDER_STATUSES.join(", ")}.`,
    };
  }

  const postponedOnly = Boolean(params.postponed_only);
  const orders = await provider.getOrders({ status });
  const filtered = (
    postponedOnly ? orders.filter((o) => o.is_postponed) : orders
  ).slice(0, MAX_RETURNED_ROWS);

  return {
    status,
    postponed_only: postponedOnly,
    count: filtered.length,
    orders: filtered.map((o) => ({
      order_no: o.order_no,
      customer_name: o.customer_name,
      service_type: o.service_type,
      technician: o.technician?.name ?? "Unassigned",
      quoted_price_rm: o.quoted_price,
      is_postponed: o.is_postponed,
      reschedule_count: o.reschedule_count,
      reschedule_reason: o.reschedule_reason,
    })),
  };
}

// ---------------------------------------------------------------------------
// Deterministic Tool Registry (Zero LLM Dependency)
// ---------------------------------------------------------------------------
export type OpsToolName =
  | "get_technician_completed_jobs"
  | "get_technician_leaderboard"
  | "get_daily_summary"
  | "get_flagged_orders"
  | "get_orders_by_status";

export const OPS_TOOL_NAMES: readonly OpsToolName[] = [
  "get_technician_completed_jobs",
  "get_technician_leaderboard",
  "get_daily_summary",
  "get_flagged_orders",
  "get_orders_by_status",
] as const;

export async function executeDeterministicOpsQuery(
  toolName: string,
  rawArgs: Record<string, unknown>,
  provider: OpsDataProvider = defaultOpsDataProvider,
  now: Date = new Date()
): Promise<Record<string, unknown>> {
  switch (toolName) {
    case "get_technician_completed_jobs":
      return getTechnicianCompletedJobs(
        {
          technician_name: String(rawArgs.technician_name ?? ""),
          time_range: normalizeTimeRange(rawArgs.time_range),
        },
        provider,
        now
      );
    case "get_technician_leaderboard":
      return getTechnicianLeaderboard(
        { time_range: normalizeTimeRange(rawArgs.time_range) },
        provider,
        now
      );
    case "get_daily_summary":
      return getDailySummary(
        {
          date_myt:
            typeof rawArgs.date_myt === "string" ? rawArgs.date_myt : undefined,
        },
        provider,
        now
      );
    case "get_flagged_orders":
      return getFlaggedOrders(
        {
          flag_type:
            typeof rawArgs.flag_type === "string" ? rawArgs.flag_type : "all",
        },
        provider
      );
    case "get_orders_by_status":
      return getOrdersByStatus(
        {
          status: String(rawArgs.status ?? ""),
          postponed_only: Boolean(rawArgs.postponed_only),
        },
        provider
      );
    default:
      return {
        error: `Unknown tool "${toolName}". Only approved deterministic read-only operational queries may be executed.`,
      };
  }
}
