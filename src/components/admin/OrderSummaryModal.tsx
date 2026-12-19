"use client";

import React from "react";
import { CheckCircle2, ExternalLink, MessageCircle, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatMytDateTime } from "@/lib/datetime";
import type { Order } from "@/lib/types";

interface OrderSummaryModalProps {
  order: Order;
  whatsappDispatchUrl: string | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export function OrderSummaryModal({
  order,
  whatsappDispatchUrl,
  title = "Service Order Created",
  subtitle = "Saved to database and recorded in audit trail",
  onClose,
}: OrderSummaryModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 bg-emerald-50/70 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-600">{subtitle}</p>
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

        <div className="space-y-4 px-6 py-5 text-sm">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 border border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Order Number</div>
              <div className="font-mono text-base font-bold text-slate-900">
                {order.order_no}
              </div>
            </div>
            <StatusBadge status={order.status} />
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <div>
              <dt className="text-xs text-slate-500">Customer</dt>
              <dd className="font-medium text-slate-900">{order.customer_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Phone</dt>
              <dd className="font-medium text-slate-900">{order.customer_phone}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Service Type</dt>
              <dd className="font-medium text-slate-900">{order.service_type}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Quoted Price</dt>
              <dd className="font-semibold text-slate-900">
                RM {order.quoted_price.toFixed(2)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500">Scheduled Date &amp; Time (MYT)</dt>
              <dd className="font-medium text-slate-900">
                {order.scheduled_for
                  ? formatMytDateTime(order.scheduled_for)
                  : "Not scheduled"}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500">Address</dt>
              <dd className="text-slate-800">{order.address}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500">Assigned Technician</dt>
              <dd className="font-medium text-slate-900">
                {order.technician
                  ? `${order.technician.name} (${order.technician.branch} · ${order.technician.phone})`
                  : "Unassigned (Pending in New queue)"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
          {whatsappDispatchUrl && (
            <a
              href={whatsappDispatchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Send WhatsApp to Technician
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
