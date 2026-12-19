"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  Paperclip,
  RefreshCw,
  Search,
  ShieldAlert,
  Trophy,
  X,
} from "lucide-react";
import { AuditLogModal } from "@/components/admin/AuditLogModal";
import { AiQueryWindow } from "@/components/manager/AiQueryWindow";
import { KpiChart, type LeaderboardRow } from "@/components/manager/KpiChart";
import { useRole } from "@/components/RoleProvider";
import { StatusBadge, SupervisorFlagBadge } from "@/components/StatusBadge";
import { formatMytDateTime, type TimeRangeKey } from "@/lib/datetime";
import { ORDER_STATUSES, type Order, type OrderStatus } from "@/lib/types";

interface KpiResponse {
  range: TimeRangeKey;
  window: { startDateMyt: string; endDateMyt: string } | null;
  summary: {
    jobs_completed: number;
    total_revenue: number;
    postponed_count: number;
    pending_review_count: number;
    flagged_jobs_count: number;
  };
  leaderboard: LeaderboardRow[];
  review_queue: Order[];
  all_orders?: Order[];
}

export default function ManagerPortalPage() {
  const { role, setRole, getActorHeaders } = useRole();
  const [range, setRange] = useState<TimeRangeKey>("this_week");
  const [kpi, setKpi] = useState<KpiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);
  const [closePromptOrder, setClosePromptOrder] = useState<Order | null>(null);

  // History & Review Queue filters
  const [statusFilter, setStatusFilter] = useState<"All" | OrderStatus>("All");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [search, setSearch] = useState("");

  const loadKpi = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/kpi?range=${range}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed loading KPI data");
      setKpi(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading KPI data");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadKpi();
  }, [loadKpi]);

  async function handleTransition(
    orderId: string,
    toStatus: "Reviewed" | "Closed"
  ): Promise<Order | null> {
    setBusyOrderId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getActorHeaders(),
        },
        body: JSON.stringify({
          action: "transition",
          to_status: toStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Status update failed");

      const updatedOrder = (data.order as Order) ?? null;
      await loadKpi();

      if (toStatus === "Reviewed" && updatedOrder) {
        setClosePromptOrder(updatedOrder);
      } else if (toStatus === "Closed") {
        setClosePromptOrder(null);
      }
      return updatedOrder;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed");
      return null;
    } finally {
      setBusyOrderId(null);
    }
  }

  const historyOrders = useMemo(
    () => kpi?.all_orders ?? kpi?.review_queue ?? [],
    [kpi]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { All: historyOrders.length };
    for (const st of ORDER_STATUSES) counts[st] = 0;
    for (const o of historyOrders) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return counts;
  }, [historyOrders]);

  const displayedOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return historyOrders.filter((o) => {
      if (statusFilter !== "All" && o.status !== statusFilter) return false;
      if (flaggedOnly && (o.supervisor_flags?.length ?? 0) === 0) return false;
      if (!q) return true;
      return (
        o.order_no.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.service_type.toLowerCase().includes(q) ||
        (o.technician?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [historyOrders, statusFilter, flaggedOnly, search]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 pb-24 space-y-6">
      {/* Header + Range Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Manager Portal · KPI, Review &amp; History
          </h1>
          <p className="text-sm text-slate-600">
            Monitor technician performance, inspect AI Workflow Supervisor
            flags, review &amp; close orders, and launch the floating AI Ops
            assistant anytime.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
            {(
              [
                { key: "this_week", label: "This Week" },
                { key: "last_week", label: "Last Week" },
                { key: "all_time", label: "All Time" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  range === opt.key
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadKpi}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {role !== "Manager" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Acting as <strong>{role}</strong>. Marking jobs as{" "}
              <strong>Reviewed</strong> or <strong>Closed</strong> is enforced
              server-side for <strong>Manager</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRole("Manager")}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Switch to Manager
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Jobs Completed
          </div>
          <div className="mt-1.5 text-3xl font-bold text-slate-900">
            {kpi?.summary.jobs_completed ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {kpi?.window
              ? `${kpi.window.startDateMyt} → ${kpi.window.endDateMyt}`
              : "All historical records"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Total Revenue
          </div>
          <div className="mt-1.5 text-3xl font-bold text-emerald-700">
            RM {(kpi?.summary.total_revenue ?? 0).toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Server-verified final amounts
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Postponed / Rescheduled
          </div>
          <div className="mt-1.5 text-3xl font-bold text-orange-600">
            {kpi?.summary.postponed_count ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Orders rescheduled in period
          </div>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-rose-700">
            <span>Supervisor Flags</span>
            <ShieldAlert className="h-4 w-4 shrink-0" />
          </div>
          <div className="mt-1.5 text-3xl font-bold text-rose-800">
            {kpi?.summary.flagged_jobs_count ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-rose-700">
            {kpi?.summary.pending_review_count ?? 0} Job Done awaiting review
          </div>
        </div>
      </section>

      {/* Leaderboard + Chart */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Trophy className="h-4 w-4 text-amber-500 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Technician Leaderboard
            </h2>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 font-semibold">#</th>
                  <th className="py-2 font-semibold">Technician</th>
                  <th className="py-2 font-semibold text-right">Jobs</th>
                  <th className="py-2 font-semibold text-right">Total (RM)</th>
                  <th className="py-2 font-semibold text-right">Postponed</th>
                  <th className="py-2 font-semibold text-right">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(kpi?.leaderboard ?? []).map((row, idx) => (
                  <tr key={row.technician_id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2.5">
                      <div className="font-semibold text-slate-900">
                        {row.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {row.branch}
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-bold text-sky-700">
                      {row.jobs_completed}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-slate-900">
                      RM {row.total_amount.toFixed(2)}
                    </td>
                    <td className="py-2.5 text-right text-slate-600">
                      {row.postponed_count}
                    </td>
                    <td className="py-2.5 text-right">
                      {row.flagged_count > 0 ? (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 border border-rose-200">
                          {row.flagged_count}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              Jobs Completed vs. Revenue (RM)
            </h2>
          </div>
          <div className="mt-3">
            <KpiChart data={kpi?.leaderboard ?? []} />
          </div>
        </div>
      </section>

      {/* Manager Review Queue & Full Order History */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Review Queue &amp; Order History ({displayedOrders.length})
              </h2>
              <p className="text-xs text-slate-600">
                Review completed jobs (Job Done → Reviewed → Closed) or inspect
                full order history. Flags trigger for final amount &gt; 1.25×
                quote or 0 photos.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search order, customer..."
                  className="w-full rounded-lg border border-slate-200 pl-8 pr-7 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    title="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flaggedOnly}
                  onChange={(e) => setFlaggedOnly(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600"
                />
                Flagged only
              </label>
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            {(["All", "Job Done", "Reviewed", "Closed", "In Progress", "Assigned", "New"] as const).map(
              (st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st} ({statusCounts[st] ?? 0})
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {displayedOrders.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No orders match the current filter.
            </div>
          ) : (
            displayedOrders.map((order) => {
              const flags = order.supervisor_flags ?? [];
              const attachments = order.attachments ?? [];

              return (
                <div
                  key={order.id}
                  className={`p-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between ${
                    flags.length > 0 ? "bg-rose-50/20" : "bg-white"
                  }`}
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {order.order_no}
                      </span>
                      <StatusBadge status={order.status} />
                      {flags.map((f) => (
                        <SupervisorFlagBadge key={f.code} flag={f} />
                      ))}
                    </div>

                    <div className="text-xs text-slate-600">
                      <strong>{order.customer_name}</strong> ·{" "}
                      {order.service_type} · Tech:{" "}
                      <strong>{order.technician?.name ?? "Unassigned"}</strong>{" "}
                      {order.completed_at
                        ? `· Completed ${formatMytDateTime(order.completed_at)}`
                        : order.scheduled_for
                        ? `· Scheduled ${formatMytDateTime(order.scheduled_for)}`
                        : ""}
                    </div>

                    {order.completion && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <div>
                          <span className="text-slate-500">Quoted:</span>{" "}
                          <strong className="text-slate-900">
                            RM {order.quoted_price.toFixed(2)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Extra:</span>{" "}
                          <strong className="text-slate-900">
                            RM {order.completion.extra_charges.toFixed(2)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Final:</span>{" "}
                          <strong className="text-sky-800">
                            RM {order.completion.final_amount.toFixed(2)}
                          </strong>{" "}
                          {order.completion.payment_received
                            ? `(${order.completion.payment_method ?? "Paid"})`
                            : "(Unpaid)"}
                        </div>
                        <div className="sm:col-span-3 text-slate-700">
                          <strong>Work Done:</strong> {order.completion.work_done}
                        </div>
                        {order.completion.remarks && (
                          <div className="sm:col-span-3 text-slate-600">
                            <strong>Remarks:</strong> {order.completion.remarks}
                          </div>
                        )}
                      </div>
                    )}

                    {flags.length > 0 && (
                      <div className="flex flex-col gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        {flags.map((f) => (
                          <div key={f.code} className="flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{f.message}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Attachments */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Paperclip className="h-3.5 w-3.5 shrink-0" />
                        {attachments.length} attachment(s):
                      </span>
                      {attachments.length === 0 ? (
                        <span className="font-medium text-amber-700">
                          None uploaded
                        </span>
                      ) : (
                        attachments.map((att) => (
                          <a
                            key={att.id}
                            href={att.public_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                          >
                            {att.file_name}
                          </a>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Review Actions */}
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectOrderId(order.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Audit
                    </button>

                    {order.status === "Job Done" && (
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => handleTransition(order.id, "Reviewed")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {busyOrderId === order.id ? "Saving..." : "Mark Reviewed"}
                      </button>
                    )}

                    {order.status === "Reviewed" && (
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => handleTransition(order.id, "Closed")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {busyOrderId === order.id ? "Closing..." : "Close Order"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Floating 3-State AI Operations Assistant */}
      <AiQueryWindow />

      {/* Post-Review Close Order Confirmation Modal */}
      {closePromptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-teal-50/70 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-teal-600 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Order Marked Reviewed
                  </h2>
                  <p className="font-mono text-xs text-slate-600">
                    {closePromptOrder.order_no} · {closePromptOrder.customer_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClosePromptOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 px-6 py-5 text-sm">
              <p className="text-slate-700">
                Ready to finalize and close{" "}
                <strong className="font-mono">{closePromptOrder.order_no}</strong>{" "}
                now?
              </p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                <div>
                  <span className="text-slate-500">Technician:</span>{" "}
                  <strong className="text-slate-900">
                    {closePromptOrder.technician?.name ?? "—"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Final Amount:</span>{" "}
                  <strong className="text-sky-800">
                    RM{" "}
                    {(
                      closePromptOrder.completion?.final_amount ??
                      closePromptOrder.quoted_price
                    ).toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Attachments:</span>{" "}
                  <strong className="text-slate-900">
                    {closePromptOrder.attachments?.length ?? 0} file(s)
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setClosePromptOrder(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Keep as Reviewed
              </button>
              <button
                type="button"
                disabled={busyOrderId === closePromptOrder.id}
                onClick={() => handleTransition(closePromptOrder.id, "Closed")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                <Archive className="h-3.5 w-3.5" />
                {busyOrderId === closePromptOrder.id
                  ? "Closing..."
                  : "Close Order Now"}
              </button>
            </div>
          </div>
        </div>
      )}

      {inspectOrderId && (
        <AuditLogModal
          orderId={inspectOrderId}
          onClose={() => setInspectOrderId(null)}
        />
      )}
    </div>
  );
}
