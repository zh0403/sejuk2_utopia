"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  LayoutDashboard,
  Wrench,
} from "lucide-react";
import { useRole } from "@/components/RoleProvider";
import type { Order } from "@/lib/types";

export default function HomePage() {
  const { setRole } = useRole();
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    fetch("/api/orders", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setOrders(data.orders ?? []))
      .catch(() => {});
  }, []);

  const counts = {
    total: orders.length,
    open: orders.filter((o) =>
      ["New", "Assigned", "In Progress"].includes(o.status)
    ).length,
    pendingReview: orders.filter((o) => o.status === "Job Done").length,
    flagged: orders.filter((o) => (o.supervisor_flags?.length ?? 0) > 0).length,
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <section className="space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Sejuk Sejuk Service
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Daily aircond bookings, field jobs, and team performance.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Total Orders</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {counts.total}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Open Jobs</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
              {counts.open}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Awaiting Review
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-700">
              {counts.pendingReview}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Flagged Jobs
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
              {counts.flagged}
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Link
          href="/admin"
          onClick={() => setRole("Admin")}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-sky-300 hover:shadow-md"
        >
          <div>
            <div className="flex items-center gap-2.5 text-slate-900">
              <ClipboardList className="h-5 w-5 text-sky-600 shrink-0" />
              <h2 className="text-base font-semibold">Admin Desk</h2>
            </div>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Create bookings, assign technicians, reschedule appointments, and
              send job details via WhatsApp.
            </p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 group-hover:gap-2 transition-all">
            Open Admin <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>

        <Link
          href="/technician"
          onClick={() => setRole("Technician")}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-sky-300 hover:shadow-md"
        >
          <div>
            <div className="flex items-center gap-2.5 text-slate-900">
              <Wrench className="h-5 w-5 text-amber-600 shrink-0" />
              <h2 className="text-base font-semibold">Technician Jobs</h2>
            </div>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              View assigned jobs, start work, upload photos or receipts, and
              send customer feedback links.
            </p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 group-hover:gap-2 transition-all">
            Open Technician <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>

        <Link
          href="/manager"
          onClick={() => setRole("Manager")}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-sky-300 hover:shadow-md"
        >
          <div>
            <div className="flex items-center gap-2.5 text-slate-900">
              <LayoutDashboard className="h-5 w-5 text-indigo-600 shrink-0" />
              <h2 className="text-base font-semibold">Manager Dashboard</h2>
            </div>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Track weekly revenue and team rankings, approve completed jobs,
              and ask AI Ops quick questions.
            </p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 group-hover:gap-2 transition-all">
            Open Manager <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>
      </section>
    </div>
  );
}
