"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Maximize2,
  Minimize2,
  PanelRight,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useRole } from "@/components/RoleProvider";

const SAMPLE_PROMPTS = [
  "What jobs did technician Ali complete last week?",
  "Which technician completed the most jobs this week?",
  "How many jobs were completed today?",
  "Which completed jobs have supervisor flags?",
  "Which technician might be overloaded this week?",
  "What is the weather in Kuala Lumpur?",
];

const LOADING_STEPS = [
  "Understanding your question...",
  "Checking live service records...",
  "Preparing your answer...",
];

interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
}

interface ChatTurn {
  id: string;
  question: string;
  askedAt: string;
  pending?: boolean;
  answer?: string;
  toolTraces?: ToolTrace[];
  timestampMyt?: string;
  error?: string;
  isRateLimited?: boolean;
}

type WindowMode = "minimized" | "popup" | "sidebar";

function formatTimeRangeLabel(raw: unknown): string {
  switch (String(raw ?? "")) {
    case "today":
      return "Today";
    case "this_week":
      return "This week";
    case "last_week":
      return "Last week";
    case "all_time":
      return "All time";
    default:
      return String(raw ?? "");
  }
}

function formatFlagTypeLabel(raw: unknown): string {
  switch (String(raw ?? "")) {
    case "HIGH_EXTRA_CHARGES":
      return "High Extra Charges";
    case "MISSING_PHOTOS":
      return "Missing Photos";
    case "all":
    case "":
      return "All flags";
    default:
      return String(raw);
  }
}

function describeToolStep(trace: ToolTrace): string {
  const args = trace.args ?? {};
  switch (trace.tool) {
    case "get_technician_completed_jobs": {
      const tech = args.technician_name
        ? String(args.technician_name)
        : "technician";
      const range = formatTimeRangeLabel(args.time_range);
      return range
        ? `Checked completed jobs for ${tech} (${range})`
        : `Checked completed jobs for ${tech}`;
    }
    case "get_technician_leaderboard": {
      const range = formatTimeRangeLabel(args.time_range);
      return range
        ? `Compared technician performance & revenue (${range})`
        : "Compared technician performance & revenue";
    }
    case "get_daily_summary": {
      const dateStr = args.date_myt ? String(args.date_myt) : "Today";
      return `Reviewed daily job summary (${dateStr})`;
    }
    case "get_flagged_orders": {
      const flag = formatFlagTypeLabel(args.flag_type);
      return `Scanned flagged orders (${flag})`;
    }
    case "get_orders_by_status": {
      const status = args.status ? String(args.status) : "matching";
      const postponed = args.postponed_only ? " · postponed only" : "";
      return `Filtered service orders by status (${status}${postponed})`;
    }
    default:
      return "Checked live operations records";
  }
}

function getLocalClockTime(): string {
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date());
}

export function AiQueryWindow() {
  const { role, setRole, getActorHeaders } = useRole();
  const [mode, setMode] = useState<WindowMode>("minimized");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingStepIdx, setLoadingStepIdx] = useState(0);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loading) {
      setLoadingStepIdx(0);
      return;
    }
    const interval = window.setInterval(() => {
      setLoadingStepIdx((prev) =>
        prev < LOADING_STEPS.length - 1 ? prev + 1 : prev
      );
    }, 1400);
    return () => window.clearInterval(interval);
  }, [loading]);

  useEffect(() => {
    if (mode !== "minimized") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, mode, loading]);

  async function submitQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const msgId = `${Date.now()}`;
    const askedAt = getLocalClockTime();
    setInput("");
    setShowSuggestions(false);
    setLoading(true);

    setMessages((prev) => [
      ...prev,
      { id: msgId, question, askedAt, pending: true },
    ]);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);

    try {
      const res = await fetch("/api/ai/query", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getActorHeaders(),
        },
        body: JSON.stringify({ question }),
        signal: controller.signal,
      });

      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        data = {
          error:
            res.status === 504
              ? "The request took too long. Please try again."
              : "Something went wrong. Please try again.",
        };
      }

      if (res.status === 429) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  pending: false,
                  error: String(
                    data.error ||
                      "Too many questions at once. Please wait a few seconds and try again."
                  ),
                  isRateLimited: true,
                }
              : m
          )
        );
        return;
      }

      if (!res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  pending: false,
                  error: String(
                    data.error ||
                      "Couldn't answer that right now. Please try again."
                  ),
                }
              : m
          )
        );
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                pending: false,
                answer: String(data.answer ?? ""),
                toolTraces: (data.tool_traces as ToolTrace[]) ?? [],
                timestampMyt: data.timestamp_myt
                  ? String(data.timestamp_myt)
                  : undefined,
              }
            : m
        )
      );
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                pending: false,
                error: isAbort
                  ? "The request took too long. Please try again."
                  : "Couldn't reach the assistant. Please check your connection and try again.",
              }
            : m
        )
      );
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  // State 1: Minimized Floating Button (bottom-right)
  if (mode === "minimized") {
    return (
      <button
        type="button"
        onClick={() => setMode("popup")}
        aria-label="Open AI Ops Assistant"
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 transition hover:bg-indigo-700 hover:scale-[1.02] active:scale-95"
      >
        <Sparkles className="h-4 w-4 shrink-0" />
        <span>AI Ops</span>
        {messages.length > 0 && (
          <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
            {messages.length}
          </span>
        )}
      </button>
    );
  }

  const isSidebar = mode === "sidebar";

  const containerClasses = isSidebar
    ? "fixed inset-y-0 right-0 z-50 flex w-full sm:w-[460px] lg:w-[520px] flex-col border-l border-slate-200 bg-white shadow-2xl"
    : "fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] sm:w-[430px] h-[600px] max-h-[84vh] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden";

  return (
    <aside aria-label="AI Ops Assistant" className={containerClasses}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-slate-900">
              AI Ops Assistant
            </h2>
            <p className="truncate text-[11px] text-slate-500">
              Live operations data · Malaysia time
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && !loading && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Clear chat history"
              aria-label="Clear chat history"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode(isSidebar ? "popup" : "sidebar")}
            title={
              isSidebar
                ? "Collapse to floating pop-up"
                : "Expand to full right side panel"
            }
            aria-label={
              isSidebar
                ? "Collapse to floating pop-up"
                : "Expand to full right side panel"
            }
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            {isSidebar ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <PanelRight className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode("minimized")}
            title="Minimize AI Assistant"
            aria-label="Minimize AI Assistant"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Chat Thread */}
      <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 space-y-4">
        {role === "Technician" && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Switch to <strong>Manager</strong> or <strong>Admin</strong> to
                ask questions.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRole("Manager")}
              className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700 shrink-0"
            >
              Switch
            </button>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 mt-0.5">
                <Bot className="h-4 w-4" />
              </div>
              <div className="rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed shadow-xs">
                Hi! Ask me about completed jobs, technician performance, revenue,
                or flagged orders.
              </div>
            </div>

            <div className="space-y-2 pl-9">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Quick Questions</span>
                {!isSidebar && (
                  <button
                    type="button"
                    onClick={() => setMode("sidebar")}
                    className="inline-flex items-center gap-1 normal-case font-medium text-indigo-600 hover:underline"
                  >
                    <Maximize2 className="h-3 w-3" />
                    Expand
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => submitQuestion(prompt)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((turn) => {
              const steps = (turn.toolTraces ?? []).map(describeToolStep);

              return (
                <div key={turn.id} className="space-y-2.5">
                  {/* User Bubble (Right) */}
                  <div className="flex flex-col items-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-indigo-600 px-3.5 py-2.5 text-xs text-white leading-relaxed shadow-xs">
                      {turn.question}
                    </div>
                    <span className="mt-1 pr-1 text-[10px] text-slate-400">
                      You · {turn.askedAt}
                    </span>
                  </div>

                  {/* AI Reply Bubble (Left) */}
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 mt-0.5">
                      <Bot className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1 max-w-[88%] space-y-1.5">
                      {turn.pending ? (
                        <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-600 shadow-xs">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 shrink-0" />
                          <span>{LOADING_STEPS[loadingStepIdx]}</span>
                        </div>
                      ) : turn.error ? (
                        <div
                          className={`rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-xs ${
                            turn.isRateLimited
                              ? "border-amber-200 bg-amber-50 text-amber-900"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {turn.error}
                        </div>
                      ) : (
                        <div className="rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-3.5 py-3 text-xs text-slate-800 shadow-xs space-y-2.5">
                          <div className="whitespace-pre-wrap leading-relaxed">
                            {turn.answer}
                          </div>

                          {/* Plain-English Process Timeline */}
                          <details className="group border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] text-slate-500 hover:text-slate-700">
                              <span className="inline-flex items-center gap-1.5">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                {steps.length > 0
                                  ? `Checked ${steps.length} live source${
                                      steps.length === 1 ? "" : "s"
                                    }`
                                  : "Direct reply"}
                              </span>
                              <span className="inline-flex items-center gap-0.5 font-medium text-indigo-600">
                                View steps
                                <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                              </span>
                            </summary>

                            <ol className="mt-2 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                              {steps.length > 0 ? (
                                <>
                                  {steps.map((stepText, idx) => (
                                    <li
                                      key={`${turn.id}-step-${idx}`}
                                      className="flex items-start gap-1.5"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                      <span>{stepText}</span>
                                    </li>
                                  ))}
                                  <li className="flex items-start gap-1.5">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                    <span>
                                      Verified figures in Malaysia time (MYT) and
                                      summarized results
                                    </span>
                                  </li>
                                </>
                              ) : (
                                <li className="flex items-start gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                                  <span>
                                    Checked request scope — no database lookup
                                    needed
                                  </span>
                                </li>
                              )}
                            </ol>
                          </details>
                        </div>
                      )}

                      {!turn.pending && turn.timestampMyt && (
                        <div className="pl-1 text-[10px] text-slate-400">
                          AI Ops · {turn.timestampMyt}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Collapsible Quick Questions Drawer (when chat has messages) */}
      {messages.length > 0 && (
        <div className="border-t border-slate-100 bg-white px-3 py-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSuggestions((v) => !v)}
            className="flex w-full items-center justify-between text-[11px] font-medium text-slate-500 hover:text-indigo-600"
          >
            <span>Quick questions</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showSuggestions ? "rotate-180" : ""
              }`}
            />
          </button>
          {showSuggestions && (
            <div className="mt-2 pb-1 flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => submitQuestion(prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Input Footer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(input);
        }}
        className="flex gap-2 border-t border-slate-100 bg-white p-3 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about jobs, technicians, flags..."
          disabled={loading}
          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 shrink-0"
        >
          <Send className="h-3.5 w-3.5 shrink-0" />
          {loading ? "..." : "Ask"}
        </button>
      </form>
    </aside>
  );
}
