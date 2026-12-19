"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Bot,
  ChevronDown,
  Maximize2,
  Minimize2,
  PanelRight,
  Send,
  Sparkles,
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

interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
}

interface QueryMessage {
  id: string;
  question: string;
  answer?: string;
  toolsUsed?: string[];
  toolTraces?: ToolTrace[];
  model?: string;
  timestampMyt?: string;
  error?: string;
  isRateLimited?: boolean;
}

type WindowMode = "minimized" | "popup" | "sidebar";

export function AiQueryWindow() {
  const { role, setRole, getActorHeaders } = useRole();
  const [mode, setMode] = useState<WindowMode>("minimized");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<QueryMessage[]>([]);

  async function submitQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const msgId = `${Date.now()}`;
    setInput("");
    setLoading(true);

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
        setMessages((prev) => [
          {
            id: msgId,
            question,
            error: String(
              data.error ||
                "Too many questions at once. Please wait a few seconds and try again."
            ),
            isRateLimited: true,
          },
          ...prev,
        ]);
        return;
      }

      if (!res.ok) {
        setMessages((prev) => [
          {
            id: msgId,
            question,
            error: String(
              data.error || "Couldn't answer that right now. Please try again."
            ),
          },
          ...prev,
        ]);
        return;
      }

      setMessages((prev) => [
        {
          id: msgId,
          question,
          answer: String(data.answer ?? ""),
          toolsUsed: (data.tools_used as string[]) ?? [],
          toolTraces: (data.tool_traces as ToolTrace[]) ?? [],
          model: data.model ? String(data.model) : undefined,
          timestampMyt: data.timestamp_myt
            ? String(data.timestamp_myt)
            : undefined,
        },
        ...prev,
      ]);
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      setMessages((prev) => [
        {
          id: msgId,
          question,
          error: isAbort
            ? "The request took too long. Please try again."
            : "Couldn't reach the assistant. Please check your connection and try again.",
        },
        ...prev,
      ]);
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
    : "fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] sm:w-[420px] h-[580px] max-h-[82vh] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden";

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

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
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

        {/* Clickable Sample Prompt Chips */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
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
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Results Feed */}
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center text-xs text-slate-500">
            Pick a question above or ask about jobs, team stats, or flagged
            orders.
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2 text-xs"
              >
                <div className="font-semibold text-slate-900">
                  {msg.question}
                </div>

                {msg.error ? (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      msg.isRateLimited
                        ? "border-amber-200 bg-amber-50 text-amber-900"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {msg.error}
                  </div>
                ) : (
                  <>
                    <div className="flex items-start gap-2 rounded-xl bg-white border border-slate-200/80 p-3 text-slate-800 whitespace-pre-wrap leading-relaxed">
                      <Bot className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">{msg.answer}</div>
                    </div>

                    <details className="group text-[11px] text-slate-500">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500 hover:text-slate-700">
                        <span>
                          {msg.toolTraces && msg.toolTraces.length > 0
                            ? "Checked live records"
                            : "Direct reply"}
                          {msg.timestampMyt ? ` · ${msg.timestampMyt}` : ""}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-medium text-indigo-600">
                          Source details
                          <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                        </span>
                      </summary>
                      <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200/80 bg-white p-2 text-[10px]">
                        <div className="flex flex-wrap items-center gap-1">
                          {msg.toolTraces && msg.toolTraces.length > 0 ? (
                            msg.toolTraces.map((trace, i) => (
                              <span
                                key={`${trace.tool}-${i}`}
                                className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-700 border border-indigo-200"
                              >
                                {trace.tool}(
                                {Object.keys(trace.args).length > 0
                                  ? JSON.stringify(trace.args)
                                  : ""}
                                )
                              </span>
                            ))
                          ) : (
                            <span className="italic text-slate-500">
                              No database lookup needed
                            </span>
                          )}
                        </div>
                        {msg.model && (
                          <div className="font-mono text-[10px] text-slate-400">
                            Model: {msg.model}
                          </div>
                        )}
                      </div>
                    </details>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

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
