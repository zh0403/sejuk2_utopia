"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRole } from "@/components/RoleProvider";
import { SupervisorFlagBadge } from "@/components/StatusBadge";
import {
  MAX_JOB_ATTACHMENTS,
  SUPERVISOR_EXTRA_CHARGE_MULTIPLIER,
  roundCurrency,
} from "@/lib/calculations";
import { formatMytDateTime } from "@/lib/datetime";
import {
  PAYMENT_METHODS,
  type JobAttachment,
  type Order,
  type PaymentMethod,
  type SupervisorFlag,
} from "@/lib/types";

interface CompleteJobSheetProps {
  order: Order;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export function CompleteJobSheet({
  order,
  onClose,
  onCompleted,
}: CompleteJobSheetProps) {
  const { actorName, getActorHeaders } = useRole();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [workDone, setWorkDone] = useState("");
  const [extraCharges, setExtraCharges] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [paymentReceived, setPaymentReceived] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("DuitNow QR");
  const [paymentAmount, setPaymentAmount] = useState("");

  const [attachments, setAttachments] = useState<JobAttachment[]>(
    order.attachments ?? []
  );
  const [attachmentType, setAttachmentType] = useState<"work_proof" | "receipt">(
    "work_proof"
  );
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Module 3 post-completion state
  const [completedResult, setCompletedResult] = useState<{
    order: Order;
    whatsappUrl: string;
    flags: SupervisorFlag[];
  } | null>(null);

  const parsedExtra = Number.isFinite(Number(extraCharges))
    ? Math.max(0, Number(extraCharges))
    : 0;
  const previewFinal = roundCurrency(order.quoted_price + parsedExtra);
  const exceedsThreshold =
    order.quoted_price > 0 &&
    previewFinal >
      roundCurrency(order.quoted_price * SUPERVISOR_EXTRA_CHARGE_MULTIPLIER);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length === 0) return;

    if (attachments.length + selected.length > MAX_JOB_ATTACHMENTS) {
      setError(
        `You can upload at most ${MAX_JOB_ATTACHMENTS} files per job (${attachments.length} already uploaded).`
      );
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("attachment_type", attachmentType);
      for (const file of selected) {
        formData.append("files", file);
      }

      const res = await fetch(`/api/orders/${order.id}/attachments`, {
        method: "POST",
        headers: getActorHeaders(),
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setAttachments((prev) => [...prev, ...(data.attachments ?? [])]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemoveAttachment(attachmentId: string) {
    setError(null);
    try {
      const res = await fetch(
        `/api/orders/${order.id}/attachments?attachmentId=${attachmentId}`,
        {
          method: "DELETE",
          headers: getActorHeaders(),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove file");
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove file");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/orders/${order.id}/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getActorHeaders(),
        },
        body: JSON.stringify({
          work_done: workDone,
          extra_charges: parsedExtra,
          remarks: remarks || null,
          payment_received: paymentReceived,
          payment_amount: paymentReceived
            ? paymentAmount
              ? Number(paymentAmount)
              : previewFinal
            : null,
          payment_method: paymentReceived ? paymentMethod : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not complete job");

      setCompletedResult({
        order: data.order,
        whatsappUrl: data.whatsapp_feedback_url,
        flags: data.supervisor_flags ?? [],
      });
      await onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete job");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <div className="font-mono text-xs font-semibold text-sky-700">
              {order.order_no}
            </div>
            <h2 className="text-base font-bold text-slate-900">
              {completedResult ? "Job Marked Done" : "Complete Service Job"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close sheet"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {completedResult ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-emerald-900">
                      Job Done &amp; Manager Notified
                    </h3>
                    <p className="mt-1 text-xs text-emerald-800">
                      Completion recorded with server-verified final amount{" "}
                      <strong>
                        RM {completedResult.order.completion?.final_amount.toFixed(2)}
                      </strong>
                      . Manager review notification has been logged to the audit
                      trail.
                    </p>
                  </div>
                </div>
              </div>

              {completedResult.flags.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    AI Workflow Supervisor Flags Raised
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {completedResult.flags.map((f) => (
                      <SupervisorFlagBadge key={f.code} flag={f} />
                    ))}
                  </div>
                  <ul className="list-disc pl-4 text-xs text-amber-900 space-y-0.5">
                    {completedResult.flags.map((f) => (
                      <li key={f.code}>{f.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              <a
                href={completedResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
              >
                <MessageCircle className="h-5 w-5" />
                Send WhatsApp Feedback to {order.customer_name}
                <ExternalLink className="h-4 w-4" />
              </a>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to My Jobs
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-sm">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  {error}
                </div>
              )}

              {/* Read-only context strip */}
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-slate-500">Customer:</span>{" "}
                  <strong className="text-slate-900">{order.customer_name}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Technician:</span>{" "}
                  <strong className="text-slate-900">{actorName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Quoted:</span>{" "}
                  <strong className="text-slate-900">
                    RM {order.quoted_price.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Time (MYT):</span>{" "}
                  <strong className="text-slate-900">
                    {formatMytDateTime(new Date())}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work Done *
                </label>
                <textarea
                  required
                  rows={3}
                  value={workDone}
                  onChange={(e) => setWorkDone(e.target.value)}
                  placeholder="Describe work completed, parts replaced, tests performed..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Extra Charges (RM)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={extraCharges}
                    onChange={(e) => setExtraCharges(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Final Amount (Auto)
                  </label>
                  <div className="flex h-[42px] items-center rounded-xl border border-sky-200 bg-sky-50 px-3.5 font-bold text-sky-900">
                    RM {previewFinal.toFixed(2)}
                  </div>
                </div>
              </div>

              {exceedsThreshold && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    Final amount exceeds quoted price by more than 25%. This will
                    be flagged for Manager review—add a clear note in Remarks.
                  </span>
                </div>
              )}

              {/* Proof Uploads (<= 6 files) */}
              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Photos / Video / PDF ({attachments.length}/{MAX_JOB_ATTACHMENTS})
                  </span>
                  <select
                    aria-label="Attachment Type"
                    value={attachmentType}
                    onChange={(e) =>
                      setAttachmentType(
                        e.target.value as "work_proof" | "receipt"
                      )
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"
                  >
                    <option value="work_proof">Work Proof</option>
                    <option value="receipt">Payment Receipt</option>
                  </select>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/mp4,video/quicktime,application/pdf"
                  onChange={handleFileSelect}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={
                    uploading || attachments.length >= MAX_JOB_ATTACHMENTS
                  }
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-sky-300 bg-sky-50/50 px-3 py-3 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  {uploading
                    ? "Uploading to Supabase Storage..."
                    : attachments.length >= MAX_JOB_ATTACHMENTS
                    ? "Maximum 6 files reached"
                    : "Tap to Upload Proof or Receipt"}
                </button>

                {attachments.length > 0 && (
                  <ul className="space-y-1.5">
                    {attachments.map((att) => (
                      <li
                        key={att.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <a
                          href={att.public_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-w-0 items-center gap-1.5 text-sky-700 hover:underline"
                        >
                          {att.mime_type.startsWith("image/") ? (
                            <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate">{att.file_name}</span>
                          <span className="shrink-0 rounded bg-slate-200 px-1 text-[10px] text-slate-600">
                            {att.attachment_type === "receipt"
                              ? "Receipt"
                              : "Proof"}
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(att.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          aria-label={`Remove ${att.file_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Optional Payment Section */}
              <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={paymentReceived}
                    onChange={(e) => setPaymentReceived(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  Payment Received from Customer
                </label>

                {paymentReceived && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Payment Method
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) =>
                          setPaymentMethod(e.target.value as PaymentMethod)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                      >
                        {PAYMENT_METHODS.map((pm) => (
                          <option key={pm} value={pm}>
                            {pm}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Amount Collected (RM)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                        placeholder={previewFinal.toFixed(2)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Any customer feedback, follow-up recommendation, or extra charge reason..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || uploading}
                className="w-full rounded-xl bg-sky-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
              >
                {submitting
                  ? "Submitting Completion..."
                  : `Mark Job Done · RM ${previewFinal.toFixed(2)}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
