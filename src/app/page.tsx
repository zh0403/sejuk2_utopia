"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  LayoutDashboard,
  Sparkles,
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
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 border border-sky-200">
          <Sparkles className="h-3.5 w-3.5" />
          Sejuk Sejuk Service Sdn Bhd · Internal Operations System
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          End-to-End Aircond Service Workflow
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Digitised operations covering Admin order dispatch, mobile-first
          Technician field completion with proof uploads, WhatsApp customer
          triggers, Manager KPIs &amp; anomaly review, and a controlled Gemini
          AI Operations Query Assistant.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs font-medium text-slate-500">Total Orders</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {counts.total}
            </div>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
            <div className="text-xs font-medium text-sky-700">Active / Open</div>
            <div className="mt-1 text-2xl font-bold text-sky-900">
              {counts.open}
            </div>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
            <div className="text-xs font-medium text-indigo-700">
              Awaiting Review
            </div>
            <div className="mt-1 text-2xl font-bold text-indigo-900">
              {counts.pendingReview}
            </div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
            <div className="text-xs font-medium text-rose-700">
              Supervisor Flags
            </div>
            <div className="mt-1 text-2xl font-bold text-rose-900">
              {counts.flagged}
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Link
          href="/admin"
          onClick={() => setRole("Admin")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <ClipboardList className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Module 1 · Admin Portal
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Desktop order entry (`ORD-YYYYMMDD-XXXX`), technician assignment,
            status filters, audit timeline, and WhatsApp dispatch links.
          </p>
          <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-sky-600 group-hover:gap-2 transition-all">
            Open Admin Portal <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>

        <Link
          href="/technician"
          onClick={() => setRole("Technician")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Wrench className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Module 2 &amp; 3 · Technician Portal
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Mobile-first field job list for Ali, John, Bala &amp; Yusoff with
            status transitions, proof uploads (&le;6 files), and WhatsApp
            feedback triggers.
          </p>
          <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-sky-600 group-hover:gap-2 transition-all">
            Open Technician Portal <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>

        <Link
          href="/manager"
          onClick={() => setRole("Manager")}
          className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <LayoutDashboard className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Manager KPI, Review &amp; AI Query
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Weekly &amp; all-time KPIs, technician leaderboard, supervisor
            anomaly flags, review queue, and Gemini AI Operations Query Window.
          </p>
          <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-sky-600 group-hover:gap-2 transition-all">
            Open Manager &amp; AI Portal <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>
      </section>
    </div>
  );
}
