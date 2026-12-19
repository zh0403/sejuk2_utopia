"use client";

import React, { useEffect, useState } from "react";
import { CalendarClock, Clock, FileText, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatMytDateTime } from "@/lib/datetime";
import type { AuditLog, Order } from "@/lib/types";

interface AuditLogModalProps {
  orderId: string;
  onClose: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  ORDER_CREATED: "Order Created",
  ORDER_ASSIGNED: "Technician Assigned",
  ORDER_REASSIGNED: "Technician Reassigned",
  ORDER_RESCHEDULED: "Appointment Rescheduled",
  STATUS_CHANGED: "Status Updated",
  JOB_COMPLETED: "Job Completed",
  MANAGER_NOTIFIED: "Manager Notified",
};

function formatActionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  return action
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function AuditLogModal({ orderId, onClose }: AuditLogModalProps) {
  const [order, setOrder] = useState<Order | null>(null);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/orders/${orderId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
        } else {
          setOrder(data.order);
          setLogs(data.audit_logs ?? []);
        }
      })
      .catch(() => setError("Couldn't load order history."))
      .finally(() => setLoading(false));
  }, [orderId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-sky-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Order History
              </h2>
              {order && (
                <p className="font-mono text-xs text-slate-500">
                  {order.order_no} · {order.customer_name}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-sm">
          {loading && <p className="text-slate-500">Loading order details...</p>}
          {error && <p className="text-rose-600">{error}</p>}

          {order && (
            <>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="text-xs text-slate-500">Status</div>
                  <div className="mt-1">
                    <StatusBadge status={order.status} />
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Quoted / Final</div>
                  <div className="mt-1 font-semibold text-slate-900">
                    RM {order.quoted_price.toFixed(2)}
                    {order.completion && (
                      <span className="text-sky-700">
                        {" "}
                        → RM {order.completion.final_amount.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-xs text-slate-500">
                    Scheduled Date &amp; Time (MYT)
                  </div>
                  <div className="mt-0.5 font-medium text-slate-800">
                    {order.scheduled_for
                      ? formatMytDateTime(order.scheduled_for)
                      : "Not scheduled"}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-xs text-slate-500">Problem Description</div>
                  <div className="mt-0.5 text-slate-800">
                    {order.problem_description}
                  </div>
                </div>
                {order.admin_notes && (
                  <div className="col-span-2">
                    <div className="text-xs text-slate-500">Admin Notes</div>
                    <div className="mt-0.5 text-slate-700">{order.admin_notes}</div>
                  </div>
                )}
              </div>

              <div>
                <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  Activity Log ({logs.length})
                </h3>
                <ol className="relative border-l border-slate-200 ml-2 space-y-4">
                  {logs.map((log) => {
                    const meta = log.metadata ?? {};
                    const rescheduledDate =
                      typeof meta.scheduled_for === "string"
                        ? meta.scheduled_for
                        : null;
                    const rescheduleReason =
                      typeof meta.reason === "string" ? meta.reason : null;
                    const techName =
                      typeof meta.technician_name === "string"
                        ? meta.technician_name
                        : null;

                    return (
                      <li key={log.id} className="ml-4">
                        <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-sky-500" />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-900">
                            {formatActionLabel(log.action)}
                            {log.from_status &&
                            log.to_status &&
                            log.from_status !== log.to_status
                              ? `: ${log.from_status} → ${log.to_status}`
                              : log.to_status && !log.from_status
                              ? `: ${log.to_status}`
                              : ""}
                          </span>
                          <span className="text-xs text-slate-500">
                            {formatMytDateTime(log.created_at)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600">
                          By <span className="font-medium">{log.actor_name}</span> (
                          {log.actor_role})
                          {techName ? ` · Assigned to ${techName}` : ""}
                        </div>
                        {log.action === "ORDER_RESCHEDULED" &&
                          (rescheduledDate || rescheduleReason) && (
                            <div className="mt-1.5 rounded-lg border border-orange-200 bg-orange-50/70 px-3 py-2 text-xs text-orange-900 space-y-0.5">
                              {rescheduledDate && (
                                <div className="flex items-center gap-1.5 font-medium">
                                  <CalendarClock className="h-3.5 w-3.5 text-orange-600 shrink-0" />
                                  <span>
                                    Rescheduled to:{" "}
                                    {formatMytDateTime(rescheduledDate)}
                                  </span>
                                </div>
                              )}
                              {rescheduleReason && (
                                <div className="text-orange-800">
                                  Reason: {rescheduleReason}
                                </div>
                              )}
                            </div>
                          )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
