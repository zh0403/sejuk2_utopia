"use client";

import React, { useState } from "react";
import { CalendarClock, X } from "lucide-react";
import { formatMytDateTime } from "@/lib/datetime";
import type { Order } from "@/lib/types";

interface RescheduleModalProps {
  order: Order;
  onClose: () => void;
  onConfirm: (params: {
    orderId: string;
    scheduledForIso: string;
    reason: string;
  }) => Promise<void>;
}

function toMytDateTimeLocalValue(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export function RescheduleModal({
  order,
  onClose,
  onConfirm,
}: RescheduleModalProps) {
  const [scheduledLocal, setScheduledLocal] = useState(() =>
    toMytDateTimeLocalValue(order.scheduled_for)
  );
  const [reason, setReason] = useState(
    order.reschedule_reason || "Customer requested a new appointment slot"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedReason = reason.trim();
    if (!scheduledLocal) {
      setError("Please select the new scheduled date and time.");
      return;
    }
    if (trimmedReason.length < 3) {
      setError("Please enter a reschedule reason (at least 3 characters).");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const scheduledForIso = new Date(`${scheduledLocal}:00+08:00`).toISOString();
      await onConfirm({
        orderId: order.id,
        scheduledForIso,
        reason: trimmedReason,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reschedule failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 bg-orange-50/70 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-5 w-5 text-orange-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Reschedule / Postpone Order
              </h2>
              <p className="font-mono text-xs text-slate-600">
                {order.order_no} · {order.customer_name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5 text-sm">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {order.scheduled_for && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Current scheduled slot:{" "}
              <strong className="text-slate-900">
                {formatMytDateTime(order.scheduled_for)}
              </strong>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Scheduled Date &amp; Time (MYT) *
            </label>
            <input
              type="datetime-local"
              required
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reschedule Reason *
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Customer unavailable, requested tomorrow afternoon..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-700 disabled:opacity-60"
            >
              {submitting ? "Saving..." : "Confirm Reschedule"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
