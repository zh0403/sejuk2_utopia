import { NextResponse } from "next/server";
import { roundCurrency } from "@/lib/calculations";
import { getMytRange, type TimeRangeKey } from "@/lib/datetime";
import { fetchOrders } from "@/lib/orders-service";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Order, Technician } from "@/lib/types";

const COMPLETED_STATUSES = new Set(["Job Done", "Reviewed", "Closed"]);

function isWithinRange(iso: string | null, startIso: string, endIso: string): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= new Date(startIso).getTime() && t <= new Date(endIso).getTime();
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawRange = (searchParams.get("range") || "this_week") as TimeRangeKey;
    const range: TimeRangeKey = ["today", "this_week", "last_week", "all_time"].includes(
      rawRange
    )
      ? rawRange
      : "this_week";

    const supabase = getSupabaseAdmin();
    const [{ data: techRows, error: techErr }, allOrders] = await Promise.all([
      supabase
        .from("technicians")
        .select("*")
        .eq("active", true)
        .order("name", { ascending: true }),
      fetchOrders(),
    ]);

    if (techErr) {
      return NextResponse.json(
        { error: `Failed loading technicians: ${techErr.message}` },
        { status: 500 }
      );
    }

    const technicians = (techRows ?? []) as Technician[];
    const dateWindow = range === "all_time" ? null : getMytRange(range);

    const completedInWindow = allOrders.filter((order) => {
      if (!COMPLETED_STATUSES.has(order.status)) return false;
      if (!dateWindow) return true;
      const ts = order.completed_at ?? order.completion?.completed_at ?? null;
      return isWithinRange(ts, dateWindow.startIso, dateWindow.endIso);
    });

    const ordersInWindow = allOrders.filter((order) => {
      if (!dateWindow) return true;
      return isWithinRange(
        order.scheduled_for ?? order.created_at,
        dateWindow.startIso,
        dateWindow.endIso
      );
    });

    const leaderboard = technicians
      .map((tech) => {
        const techCompleted = completedInWindow.filter(
          (o) => o.assigned_technician_id === tech.id
        );
        const techPostponed = ordersInWindow.filter(
          (o) => o.assigned_technician_id === tech.id && o.is_postponed
        );
        const totalAmount = roundCurrency(
          techCompleted.reduce(
            (sum, o) => sum + (o.completion?.final_amount ?? o.quoted_price),
            0
          )
        );
        const flaggedCount = techCompleted.filter(
          (o) => (o.supervisor_flags?.length ?? 0) > 0
        ).length;

        return {
          technician_id: tech.id,
          name: tech.name,
          branch: tech.branch,
          jobs_completed: techCompleted.length,
          total_amount: totalAmount,
          postponed_count: techPostponed.length,
          flagged_count: flaggedCount,
          avg_ticket:
            techCompleted.length > 0
              ? roundCurrency(totalAmount / techCompleted.length)
              : 0,
        };
      })
      .sort((a, b) => {
        if (b.jobs_completed !== a.jobs_completed) {
          return b.jobs_completed - a.jobs_completed;
        }
        return b.total_amount - a.total_amount;
      });

    const totalRevenue = roundCurrency(
      completedInWindow.reduce(
        (sum, o) => sum + (o.completion?.final_amount ?? o.quoted_price),
        0
      )
    );
    const postponedCount = ordersInWindow.filter((o) => o.is_postponed).length;
    const reviewQueue: Order[] = allOrders
      .filter((o) => o.status === "Job Done" || o.status === "Reviewed")
      .sort((a, b) => {
        // Prioritize Job Done with supervisor flags first
        const aScore =
          (a.status === "Job Done" ? 10 : 0) +
          (a.supervisor_flags?.length ?? 0) * 5;
        const bScore =
          (b.status === "Job Done" ? 10 : 0) +
          (b.supervisor_flags?.length ?? 0) * 5;
        if (bScore !== aScore) return bScore - aScore;
        return (b.completed_at ?? b.created_at).localeCompare(
          a.completed_at ?? a.created_at
        );
      });

    const pendingReviewCount = allOrders.filter(
      (o) => o.status === "Job Done"
    ).length;
    const flaggedJobsCount = allOrders.filter(
      (o) =>
        COMPLETED_STATUSES.has(o.status) &&
        (o.supervisor_flags?.length ?? 0) > 0
    ).length;

    const historyOrders: Order[] = [...allOrders].sort((a, b) => {
      const priority = (o: Order) => {
        if (o.status === "Job Done") return 30 + (o.supervisor_flags?.length ?? 0) * 5;
        if (o.status === "Reviewed") return 20;
        if (o.status === "Closed") return 10;
        return 0;
      };
      const diff = priority(b) - priority(a);
      if (diff !== 0) return diff;
      return (b.completed_at ?? b.created_at).localeCompare(
        a.completed_at ?? a.created_at
      );
    });

    return NextResponse.json({
      range,
      window: dateWindow,
      summary: {
        jobs_completed: completedInWindow.length,
        total_revenue: totalRevenue,
        postponed_count: postponedCount,
        pending_review_count: pendingReviewCount,
        flagged_jobs_count: flaggedJobsCount,
      },
      leaderboard,
      review_queue: reviewQueue,
      all_orders: historyOrders,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
