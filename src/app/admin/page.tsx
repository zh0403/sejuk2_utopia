"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Eye,
  MessageCircle,
  PlusCircle,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { AuditLogModal } from "@/components/admin/AuditLogModal";
import { OrderSummaryModal } from "@/components/admin/OrderSummaryModal";
import { RescheduleModal } from "@/components/admin/RescheduleModal";
import { ScheduledDateTimePicker } from "@/components/admin/ScheduledDateTimePicker";
import { useRole } from "@/components/RoleProvider";
import { StatusBadge, SupervisorFlagBadge } from "@/components/StatusBadge";
import { formatMytDateTime, getMytCompactDate } from "@/lib/datetime";
import {
  ORDER_STATUSES,
  SERVICE_TYPES,
  type Order,
  type OrderStatus,
} from "@/lib/types";
import { buildAdminDispatchWhatsAppUrl } from "@/lib/whatsapp";

type SearchField =
  | "all"
  | "order_no"
  | "customer_name"
  | "customer_phone"
  | "address"
  | "service_type"
  | "technician";

const SEARCH_FIELD_OPTIONS: { key: SearchField; label: string }[] = [
  { key: "all", label: "All Fields" },
  { key: "order_no", label: "Order No" },
  { key: "customer_name", label: "Customer" },
  { key: "customer_phone", label: "Phone" },
  { key: "address", label: "Address" },
  { key: "service_type", label: "Service" },
  { key: "technician", label: "Technician" },
];

function getDefaultMytDateTimeLocal(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export default function AdminPortalPage() {
  const { role, setRole, technicians, getActorHeaders } = useRole();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"All" | OrderStatus>("All");
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<SearchField>("all");
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Form & drawer state
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [address, setAddress] = useState("");
  const [serviceType, setServiceType] = useState<string>(SERVICE_TYPES[0]);
  const [problemDescription, setProblemDescription] = useState("");
  const [quotedPrice, setQuotedPrice] = useState("180");
  const [scheduledForLocal, setScheduledForLocal] = useState(() =>
    getDefaultMytDateTimeLocal()
  );
  const [assignedTechId, setAssignedTechId] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modals
  const [summaryModal, setSummaryModal] = useState<{
    order: Order;
    whatsappUrl: string | null;
    title: string;
    subtitle: string;
  } | null>(null);
  const [rescheduleOrder, setRescheduleOrder] = useState<Order | null>(null);
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);
  const [assigningOrderId, setAssigningOrderId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load orders");
      setOrders(data.orders ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (!isNewOrderOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsNewOrderOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isNewOrderOpen]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { All: orders.length };
    for (const s of ORDER_STATUSES) counts[s] = 0;
    for (const o of orders) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "All" && o.status !== statusFilter) return false;
      if (!q) return true;

      switch (searchField) {
        case "order_no":
          return o.order_no.toLowerCase().includes(q);
        case "customer_name":
          return o.customer_name.toLowerCase().includes(q);
        case "customer_phone":
          return o.customer_phone.toLowerCase().includes(q);
        case "address":
          return o.address.toLowerCase().includes(q);
        case "service_type":
          return o.service_type.toLowerCase().includes(q);
        case "technician":
          return (o.technician?.name.toLowerCase().includes(q) ?? false);
        case "all":
        default:
          return (
            o.order_no.toLowerCase().includes(q) ||
            o.customer_name.toLowerCase().includes(q) ||
            o.customer_phone.toLowerCase().includes(q) ||
            o.address.toLowerCase().includes(q) ||
            o.service_type.toLowerCase().includes(q) ||
            (o.technician?.name.toLowerCase().includes(q) ?? false)
          );
      }
    });
  }, [orders, statusFilter, search, searchField]);

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const scheduledForIso = scheduledForLocal
        ? new Date(`${scheduledForLocal}:00+08:00`).toISOString()
        : null;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getActorHeaders(),
        },
        body: JSON.stringify({
          customer_name: customerName,
          customer_phone: customerPhone,
          address,
          service_type: serviceType,
          problem_description: problemDescription,
          quoted_price: Number(quotedPrice),
          scheduled_for: scheduledForIso,
          assigned_technician_id: assignedTechId || null,
          admin_notes: adminNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not create service order");
      }

      setIsNewOrderOpen(false);
      setSummaryModal({
        order: data.order,
        whatsappUrl: data.whatsapp_dispatch_url ?? null,
        title: "Service Order Created",
        subtitle: "Order saved and ready for dispatch",
      });

      // Reset form
      setCustomerName("");
      setCustomerPhone("");
      setAddress("");
      setProblemDescription("");
      setQuotedPrice("180");
      setScheduledForLocal(getDefaultMytDateTimeLocal());
      setAssignedTechId("");
      setAdminNotes("");

      await loadOrders();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create order");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignTechnician(order: Order, technicianId: string) {
    if (!technicianId) return;
    const wasAssigned = Boolean(order.assigned_technician_id);
    setAssigningOrderId(order.id);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getActorHeaders(),
        },
        body: JSON.stringify({
          action: "assign",
          technician_id: technicianId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Assignment failed");

      setSummaryModal({
        order: data.order,
        whatsappUrl: data.whatsapp_dispatch_url ?? null,
        title: wasAssigned ? "Technician Reassigned" : "Technician Assigned",
        subtitle: "Technician assignment updated",
      });

      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assignment failed");
    } finally {
      setAssigningOrderId(null);
    }
  }

  async function handleConfirmReschedule(params: {
    orderId: string;
    scheduledForIso: string;
    reason: string;
  }) {
    const res = await fetch(`/api/orders/${params.orderId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...getActorHeaders(),
      },
      body: JSON.stringify({
        action: "reschedule",
        reason: params.reason,
        scheduled_for: params.scheduledForIso,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Reschedule failed");
    await loadOrders();
  }

  const orderNoPreview = `ORD-${getMytCompactDate()}-XXXX`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Desk
          </h1>
          <p className="text-sm text-slate-600">
            Create bookings, assign technicians, and send WhatsApp updates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadOrders}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setIsNewOrderOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-700"
          >
            <PlusCircle className="h-4 w-4" />
            New Service Order
          </button>
        </div>
      </div>

      {role !== "Admin" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Currently viewing as <strong>{role}</strong>. Switch to{" "}
              <strong>Admin</strong> to create or assign orders.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRole("Admin")}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Switch to Admin
          </button>
        </div>
      )}

      {/* Full-Width Orders Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Service Orders ({filteredOrders.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                aria-label="Search field scope"
                value={searchField}
                onChange={(e) => setSearchField(e.target.value as SearchField)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none"
              >
                {SEARCH_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    Filter: {opt.label}
                  </option>
                ))}
              </select>
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${
                    SEARCH_FIELD_OPTIONS.find((o) => o.key === searchField)
                      ?.label.toLowerCase() ?? "orders"
                  }...`}
                  className="w-full rounded-lg border border-slate-200 pl-8 pr-8 py-1.5 text-xs focus:border-sky-500 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    title="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            {(["All", ...ORDER_STATUSES] as const).map((st) => {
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
            })}
          </div>
        </div>

        {error && (
          <div className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Order &amp; Schedule</th>
                <th className="px-4 py-3 font-semibold">Customer &amp; Service</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Technician</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Loading service orders...
                  </td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No orders match the current filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const waDispatchUrl = order.technician
                    ? buildAdminDispatchWhatsAppUrl({
                        technicianPhone: order.technician.phone,
                        technicianName: order.technician.name,
                        orderNo: order.order_no,
                        customerName: order.customer_name,
                        customerPhone: order.customer_phone,
                        address: order.address,
                        serviceType: order.service_type,
                        quotedPrice: order.quoted_price,
                        adminNotes: order.admin_notes,
                      })
                    : null;

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="font-mono font-semibold text-slate-900">
                          {order.order_no}
                        </div>
                        {order.scheduled_for && (
                          <div className="mt-0.5 text-[11px] font-medium text-sky-700">
                            Sched: {formatMytDateTime(order.scheduled_for)}
                          </div>
                        )}
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          Created: {formatMytDateTime(order.created_at)}
                        </div>
                        {order.is_postponed && (
                          <span
                            title={order.reschedule_reason ?? undefined}
                            className="mt-1 inline-flex items-center rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-orange-700 border border-orange-200"
                          >
                            Rescheduled ×{order.reschedule_count}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top max-w-[320px]">
                        <div className="font-medium text-slate-900">
                          {order.customer_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {order.service_type} · {order.customer_phone}
                        </div>
                        <div
                          className="mt-0.5 truncate text-[11px] text-slate-500"
                          title={order.address}
                        >
                          {order.address}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap tabular-nums">
                        <div className="font-medium text-slate-900">
                          RM {order.quoted_price.toFixed(2)}
                        </div>
                        {order.completion && (
                          <div className="text-[11px] font-semibold text-sky-700">
                            Final: RM {order.completion.final_amount.toFixed(2)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        {order.status === "New" || order.status === "Assigned" ? (
                          <div className="flex items-center gap-1">
                            <UserPlus className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <select
                              aria-label={`Assign technician for ${order.order_no}`}
                              disabled={assigningOrderId === order.id}
                              value={order.assigned_technician_id ?? ""}
                              onChange={(e) =>
                                handleAssignTechnician(order, e.target.value)
                              }
                              className="rounded border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-800 focus:border-sky-500 focus:outline-none"
                            >
                              <option value="">Unassigned</option>
                              {technicians.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <span className="font-medium text-slate-800">
                            {order.technician?.name ?? "—"}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={order.status} />
                          {order.supervisor_flags?.map((flag) => (
                            <SupervisorFlagBadge key={flag.code} flag={flag} />
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {waDispatchUrl ? (
                            <a
                              href={waDispatchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send WhatsApp dispatch to technician"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              WA
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled
                              title="Assign a technician first to send WhatsApp"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-400 cursor-not-allowed"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              WA
                            </button>
                          )}
                          {!["Job Done", "Reviewed", "Closed"].includes(
                            order.status
                          ) ? (
                            <button
                              type="button"
                              onClick={() => setRescheduleOrder(order)}
                              title="Reschedule order"
                              className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              title="Completed or closed orders cannot be rescheduled"
                              className="rounded-md border border-slate-200 bg-slate-100 p-1 text-slate-300 cursor-not-allowed"
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectOrderId(order.id)}
                            title="View order history"
                            className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Right-Side Slide-Over Drawer: New Service Order */}
      {isNewOrderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-order-drawer-title"
          onClick={() => setIsNewOrderOpen(false)}
          className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl"
          >
            {/* Sticky Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlusCircle className="h-5 w-5 text-sky-600 shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="new-order-drawer-title"
                    className="text-base font-semibold text-slate-900"
                  >
                    New Service Order
                  </h2>
                  <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                    {orderNoPreview}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewOrderOpen(false)}
                aria-label="Close new service order drawer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Form Body + Sticky Footer */}
            <form
              onSubmit={handleCreateOrder}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm">
                {formError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Ahmad Faizal"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Phone *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="012-3456789"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Quoted Price (RM) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      value={quotedPrice}
                      onChange={(e) => setQuotedPrice(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <ScheduledDateTimePicker
                  value={scheduledForLocal}
                  onChange={setScheduledForLocal}
                  dateLabel="Scheduled Date (MYT) *"
                  timeLabel="Scheduled Time (MYT) *"
                  accentColor="sky"
                />

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Service Address *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="No. 12, Jalan Sejuk, Shah Alam"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Service Type *
                    </label>
                    <select
                      value={serviceType}
                      onChange={(e) => setServiceType(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    >
                      {SERVICE_TYPES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Assign Technician
                    </label>
                    <select
                      value={assignedTechId}
                      onChange={(e) => setAssignedTechId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    >
                      <option value="">Unassigned (New)</option>
                      {technicians.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.branch})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Problem Description *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={problemDescription}
                    onChange={(e) => setProblemDescription(e.target.value)}
                    placeholder="Describe unit HP, symptoms, error codes..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Guardhouse access, ladder needed, preferred slot..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setIsNewOrderOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                >
                  {submitting ? "Creating Order..." : "Create & Save Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {summaryModal && (
        <OrderSummaryModal
          order={summaryModal.order}
          whatsappDispatchUrl={summaryModal.whatsappUrl}
          title={summaryModal.title}
          subtitle={summaryModal.subtitle}
          onClose={() => setSummaryModal(null)}
        />
      )}

      {rescheduleOrder && (
        <RescheduleModal
          order={rescheduleOrder}
          onClose={() => setRescheduleOrder(null)}
          onConfirm={handleConfirmReschedule}
        />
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
