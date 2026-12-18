"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Bot,
  Database,
  Send,
  Sparkles,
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

export function AiQueryWindow() {
  const { role, setRole, getActorHeaders } = useRole();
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
              ? "Request timed out on the server (504). Please retry or check GEMINI_MODEL."
              : `Unexpected non-JSON response (HTTP ${res.status}).`,
        };
      }

      if (res.status === 429) {
        setMessages((prev) => [
          {
            id: msgId,
            question,
            error: String(
              data.error ||
                "AI rate limit reached (429). Please wait a few seconds and retry."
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
              data.error || `Could not process AI query (HTTP ${res.status}).`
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
            ? "AI query timed out after 45 seconds. Please retry or check Vercel logs / GEMINI_MODEL."
            : "Network error contacting /api/ai/query.",
        },
        ...prev,
      ]);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-sky-50 via-white to-indigo-50 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              AI Operations Query Window
            </h2>
            <p className="text-xs text-slate-600">
              Gemini handles natural-language intent &amp; synthesis; 5
              deterministic Supabase functions handle all data retrieval (UTC+8).
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
          <Database className="h-3 w-3" />
          NL Layer → Deterministic Tools
        </span>
      </div>

      <div className="p-5 space-y-4">
        {role === "Technician" && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                AI Operations Query Window requires <strong>Manager</strong> or{" "}
                <strong>Admin</strong> role.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRole("Manager")}
              className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
            >
              Switch to Manager
            </button>
          </div>
        )}

        {/* Clickable Sample Prompt Chips */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Sample Queries
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => submitQuestion(prompt)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(input);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask an operational question (e.g. What jobs did Ali complete last week?)"
            disabled={loading}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {loading ? "Querying..." : "Ask"}
          </button>
        </form>

        {/* Results Feed */}
        {messages.length > 0 && (
          <div className="space-y-3 pt-1">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-sm"
              >
                <div className="font-semibold text-slate-900">
                  Q: {msg.question}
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
                    <div className="flex items-start gap-2.5 rounded-xl bg-white border border-slate-200 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                      <Bot className="h-4 w-4 text-indigo-600 shrink-0 mt-1" />
                      <div className="min-w-0 flex-1">{msg.answer}</div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>Deterministic queries executed:</span>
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
                          <span className="italic">
                            None (out-of-scope / direct)
                          </span>
                        )}
                      </div>
                      {msg.model && (
                        <span className="font-mono text-[10px]">
                          {msg.model} · {msg.timestampMyt}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
