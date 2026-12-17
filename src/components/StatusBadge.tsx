import React from "react";
import type { OrderStatus, SupervisorFlag } from "@/lib/types";

const STATUS_STYLES: Record<OrderStatus, string> = {
  New: "bg-slate-100 text-slate-700 border-slate-300",
  Assigned: "bg-sky-50 text-sky-700 border-sky-200",
  "In Progress": "bg-amber-50 text-amber-800 border-amber-200",
  "Job Done": "bg-indigo-50 text-indigo-700 border-indigo-200",
  Reviewed: "bg-teal-50 text-teal-700 border-teal-200",
  Closed: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function SupervisorFlagBadge({ flag }: { flag: SupervisorFlag }) {
  const style =
    flag.severity === "high"
      ? "bg-rose-50 text-rose-700 border-rose-200"
      : "bg-amber-50 text-amber-800 border-amber-200";
  const label =
    flag.code === "HIGH_EXTRA_CHARGES" ? "High Extra Charges" : "No Photos";
  return (
    <span
      title={flag.message}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${style}`}
    >
      {label}
    </span>
  );
}
