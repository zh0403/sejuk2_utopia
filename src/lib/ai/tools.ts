import { Type, type FunctionDeclaration } from "@google/genai";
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
import { ORDER_STATUSES, type Order, type OrderStatus, type Technician } from "@/lib/types";

const COMPLETED_STATUSES = new Set<OrderStatus>(["Job Done", "Reviewed", "Closed"]);
const MAX_RETURNED_ROWS = 20;

export interface AiDataProvider {
  getTechnicians: () => Promise<Technician[]>;
  getOrders: (filters?: {
    status?: string | null;
    technicianId?: string | null;
  }) => Promise<Order[]>;
}

export const defaultAiDataProvider: AiDataProvider = {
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

export const AI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_technician_completed_jobs",
    description:
      "Retrieve the list of completed service jobs (Job Done, Reviewed, or Closed) for a specific technician within a time range in Asia/Kuala_Lumpur (UTC+8).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        technician_name: {
          type: Type.STRING,
          description: "Technician name (e.g. Ali, John, Bala, Yusoff).",
        },
        time_range: {
          type: Type.STRING,
          description:
            "Time window in MYT: 'today', 'this_week', 'last_week', or 'all_time'.",
          enum: ["today", "this_week", "last_week", "all_time"],
        },
      },
      required: ["technician_name", "time_range"],
    },
  },
  {
    name: "get_technician_leaderboard",
    description:
      "Get ranked technician performance metrics (jobs completed, total revenue RM, postponed count, team average) for a time range. Useful for finding top performers or overloaded technicians.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        time_range: {
          type: Type.STRING,
          description:
            "Time window in MYT: 'today', 'this_week', 'last_week', or 'all_time'.",
          enum: ["today", "this_week", "last_week", "all_time"],
        },
      },
      required: ["time_range"],
    },
  },
  {
    name: "get_daily_summary",
    description:
      "Get a summary of service jobs completed on a specific date in Asia/Kuala_Lumpur (UTC+8), including total count, revenue, and order breakdown. Defaults to today if date_myt is omitted.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date_myt: {
          type: Type.STRING,
          description: "Optional date in YYYY-MM-DD (MYT). Omit for today.",
        },
      },
    },
  },
  {
    name: "get_flagged_orders",
    description:
      "Retrieve completed orders flagged by the AI Workflow Supervisor for anomalies: final amount exceeding quoted price by >25% (HIGH_EXTRA_CHARGES) or 0 photos uploaded (MISSING_PHOTOS).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        flag_type: {
          type: Type.STRING,
          description: "Filter by flag type: 'all', 'HIGH_EXTRA_CHARGES', or 'MISSING_PHOTOS'.",
          enum: ["all", "HIGH_EXTRA_CHARGES", "MISSING_PHOTOS"],
        },
      },
    },
  },
  {
    name: "get_orders_by_status",
    description:
      "Retrieve operational orders filtered by workflow status (New, Assigned, In Progress, Job Done, Reviewed, Closed) and optionally only postponed/rescheduled orders.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: "Workflow status to filter by.",
          enum: [...ORDER_STATUSES],
        },
        postponed_only: {
          type: Type.BOOLEAN,
          description: "If true, return only postponed/rescheduled orders.",
        },
      },
      required: ["status"],
    },
  },
];

function isInWindow(iso: string | null, startIso: string, endIso: string): boolean {
  if (!iso) return false;
  const ms = new Date(iso).getTime();
  return ms >= new Date(startIso).getTime() && ms <= new Date(endIso).getTime();
}

export async function executeAiTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  provider: AiDataProvider = defaultAiDataProvider,
  now: Date = new Date()
): Promise<Record<string, unknown>> {
  switch (toolName) {
    case "get_technician_completed_jobs": {
      const techName = String(rawArgs.technician_name ?? "").trim();
      const rawRange = String(rawArgs.time_range ?? "this_week") as TimeRangeKey;
      const range: TimeRangeKey = ["today", "this_week", "last_week", "all_time"].includes(
        rawRange
      )
        ? rawRange
        : "this_week";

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
          completed_at_myt: o.completed_at
            ? formatMytDateTime(o.completed_at)
            : null,
        })),
      };
    }

    case "get_technician_leaderboard": {
      const rawRange = String(rawArgs.time_range ?? "this_week") as TimeRangeKey;
      const range: TimeRangeKey = ["today", "this_week", "last_week", "all_time"].includes(
        rawRange
      )
        ? rawRange
        : "this_week";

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

    case "get_daily_summary": {
      const dateStr =
        typeof rawArgs.date_myt === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.date_myt)
          ? rawArgs.date_myt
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
          completed_at_myt: o.completed_at
            ? formatMytDateTime(o.completed_at)
            : null,
        })),
      };
    }

    case "get_flagged_orders": {
      const flagType = String(rawArgs.flag_type ?? "all");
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

    case "get_orders_by_status": {
      const status = String(rawArgs.status ?? "") as OrderStatus;
      if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
        return {
          error: `Invalid status "${status}". Valid statuses: ${ORDER_STATUSES.join(", ")}.`,
        };
      }
      const postponedOnly = Boolean(rawArgs.postponed_only);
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

    default:
      return {
        error: `Unknown tool "${toolName}". Only approved read-only operational tools may be executed.`,
      };
  }
}
