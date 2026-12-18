"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Paperclip,
  Phone,
  Play,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { useRole } from "@/components/RoleProvider";
import { StatusBadge, SupervisorFlagBadge } from "@/components/StatusBadge";
import { CompleteJobSheet } from "@/components/technician/CompleteJobSheet";
import { formatMytDateTime } from "@/lib/datetime";
import type { Order } from "@/lib/types";

export default function TechnicianPortalPage() {
  const {
    role,
    setRole,
    technicians,
    activeTechnician,
    setActiveTechnicianId,
    getActorHeaders,
  } = useRole();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "completed">("active");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [completingOrder, setCompletingOrder] = useState<Order | null>(null);

  const loadJobs = useCallback(async () => {
    if (!activeTechnician?.id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/orders?technicianId=${encodeURIComponent(activeTechnician.id)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load jobs");
      setOrders(data.orders ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load jobs");
    } finally {
      setLoading(false);
    }
  }, [activeTechnician?.id]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const activeJobs = useMemo(
    () =>
      orders
        .filter((o) => o.status === "Assigned" || o.status === "In Progress")
        .sort((a, b) => {
          if (a.status === "In Progress" && b.status !== "In Progress") return -1;
          if (b.status === "In Progress" && a.status !== "In Progress") return 1;
          return b.created_at.localeCompare(a.created_at);
        }),
    [orders]
  );

  const completedJobs = useMemo(
    () =>
      orders.filter((o) =>
        ["Job Done", "Reviewed", "Closed"].includes(o.status)
      ),
    [orders]
  );

  const displayedJobs = tab === "active" ? activeJobs : completedJobs;

  async function handleStartJob(orderId: string) {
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
          to_status: "In Progress",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start job");
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start job");
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-5 space-y-4">
      {/* Header + Quick Tech Selector */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Field Jobs · {activeTechnician?.name ?? "..."}
          </h1>
          <p className="text-xs text-slate-500">
            {activeTechnician
              ? `${activeTechnician.branch} Branch · ${activeTechnician.phone}`
              : "Mobile-first technician workflow"}
          </p>
        </div>
        <button
          type="button"
          onClick={loadJobs}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Sync
        </button>
      </div>

      {/* Quick Tech Pills for Demo */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {technicians.map((tech) => {
          const isSelected = tech.id === activeTechnician?.id;
          return (
            <button
              key={tech.id}
              type="button"
              onClick={() => {
                setActiveTechnicianId(tech.id);
                if (role !== "Technician") setRole("Technician");
              }}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                isSelected
                  ? "bg-sky-600 text-white shadow-sm"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {tech.name}
            </button>
          );
        })}
      </div>

      {role !== "Technician" && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Acting as <strong>{role}</strong>. Switch to Technician to start
              or complete jobs.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRole("Technician")}
            className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1.5 font-semibold text-white hover:bg-amber-700"
          >
            Switch
          </button>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="grid grid-cols-2 rounded-xl bg-slate-200/70 p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab("active")}
          className={`rounded-lg py-2.5 transition-colors ${
            tab === "active"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600"
          }`}
        >
          Active Jobs ({activeJobs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("completed")}
          className={`rounded-lg py-2.5 transition-colors ${
            tab === "completed"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600"
          }`}
        >
          Completed ({completedJobs.length})
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Job Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading assigned jobs...
        </div>
      ) : displayedJobs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <Wrench className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            {tab === "active"
              ? "No active jobs assigned right now."
              : "No completed jobs yet."}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {displayedJobs.map((job) => (
            <article
              key={job.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-bold text-slate-900">
                    {job.order_no}
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    {job.customer_name}
                  </div>
                  <div className="text-xs font-medium text-sky-700">
                    {job.service_type} · Quoted RM {job.quoted_price.toFixed(2)}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={job.status} />
                  {job.is_postponed && (
                    <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 border border-orange-200">
                      Rescheduled ×{job.reschedule_count}
                    </span>
                  )}
                </div>
              </div>

              <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                {job.problem_description}
              </p>

              {job.admin_notes && (
                <p className="text-xs text-amber-800 bg-amber-50/70 rounded-lg px-3 py-1.5 border border-amber-100">
                  <strong>Note:</strong> {job.admin_notes}
                </p>
              )}

              <div className="flex flex-col gap-1.5 text-xs text-slate-600">
                <a
                  href={`tel:${job.customer_phone}`}
                  className="inline-flex items-center gap-1.5 text-sky-700 font-medium"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0" />
                  {job.customer_phone}
                </a>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-1.5 hover:text-sky-700"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{job.address}</span>
                </a>
              </div>

              {/* Action Buttons */}
              {job.status === "Assigned" && (
                <button
                  type="button"
                  disabled={busyOrderId === job.id}
                  onClick={() => handleStartJob(job.id)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                >
                  <Play className="h-4 w-4" />
                  {busyOrderId === job.id ? "Starting..." : "Start Job"}
                </button>
              )}

              {job.status === "In Progress" && (
                <button
                  type="button"
                  onClick={() => setCompletingOrder(job)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Complete Job &amp; Upload Proof
                </button>
              )}

              {job.completion && (
                <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      Completed {formatMytDateTime(job.completion.completed_at)}
                    </span>
                    <span className="font-bold text-slate-900">
                      Final: RM {job.completion.final_amount.toFixed(2)}
                    </span>
                  </div>
                  <div className="text-slate-700">{job.completion.work_done}</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      <Paperclip className="h-3 w-3" />
                      {job.attachments?.length ?? 0} file(s)
                    </span>
                    {job.supervisor_flags?.map((f) => (
                      <SupervisorFlagBadge key={f.code} flag={f} />
                    ))}
                  </div>
                  {job.completion.whatsapp_feedback_url && (
                    <a
                      href={job.completion.whatsapp_feedback_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp Customer Feedback Link
                    </a>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {completingOrder && (
        <CompleteJobSheet
          order={completingOrder}
          onClose={() => setCompletingOrder(null)}
          onCompleted={loadJobs}
        />
      )}
    </div>
  );
}
