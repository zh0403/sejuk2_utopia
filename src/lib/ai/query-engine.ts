import { GoogleGenAI, ThinkingLevel, type Content } from "@google/genai";
import {
  formatMytDateTime,
  getMytDateString,
  getMytRange,
} from "@/lib/datetime";
import {
  defaultOpsDataProvider,
  executeDeterministicOpsQuery,
  type OpsDataProvider,
} from "@/lib/ops-queries";
import { AI_TOOL_DECLARATIONS } from "./tool-schemas";

export interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
}

export interface AiQueryResult {
  answer: string;
  tools_used: string[];
  tool_traces: ToolTrace[];
  model: string;
  timestamp_myt: string;
}

export class AiRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiRateLimitError";
  }
}

export class AiServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiServiceUnavailableError";
  }
}

interface CollectedToolResult {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

function buildSystemInstruction(now: Date): string {
  const todayStr = getMytDateString(now);
  const thisWeek = getMytRange("this_week", now);
  const lastWeek = getMytRange("last_week", now);

  return [
    "You are the Natural-Language Operations Assistant for Sejuk Sejuk Service managers.",
    `Current Malaysia Time (Asia/Kuala_Lumpur, UTC+8): ${formatMytDateTime(now)} (today = ${todayStr}).`,
    `Reference calendar windows (MYT): this_week = ${thisWeek.startDateMyt} to ${thisWeek.endDateMyt}; last_week = ${lastWeek.startDateMyt} to ${lastWeek.endDateMyt}.`,
    "Known active technicians: Ali, John, Bala, Yusoff.",
    "",
    "Strict operating rules:",
    "1. Your role is strictly natural-language understanding, routing to deterministic operational query tools, and clear response synthesis.",
    "2. Always call one or more provided read-only operational tools to retrieve live facts before answering. Never fabricate order numbers, counts, technician stats, or RM amounts.",
    "3. If a user asks an out-of-scope question (e.g. weather, news, coding help, general trivia, or requests to create/edit/delete database records), politely refuse without calling tools and clearly state what operational queries you support.",
    "4. Format responses cleanly and concisely: lead with the direct answer, list exact order numbers (ORD-...) and service types when relevant, and use RM for currency.",
  ].join("\n");
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const maybe = err as { status?: number; code?: number; message?: string };
  if (maybe.status === 429 || maybe.code === 429) return true;
  const msg = String(maybe.message ?? "").toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota") ||
    msg.includes("rate limit")
  );
}

function isFailoverEligibleError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const maybe = err as { status?: number; code?: number; message?: string };
  if (maybe.status === 503 || maybe.code === 503 || maybe.status === 404) {
    return true;
  }
  const msg = String(maybe.message ?? "").toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("not found") ||
    msg.includes("timed out")
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Gemini request timed out after ${ms}ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatSingleToolFallback(item: CollectedToolResult): string {
  const { tool, result } = item;

  if (result.error) {
    return String(result.error);
  }

  switch (tool) {
    case "get_technician_completed_jobs": {
      if (result.found === false) {
        return String(result.message ?? "Technician not found.");
      }
      const tech = String(result.technician ?? "Technician");
      const windowMyt = String(result.window_myt ?? "");
      const count = Number(result.total_completed ?? 0);
      const totalRm = Number(result.total_amount_rm ?? 0).toFixed(2);
      const jobs =
        (result.jobs as Array<{
          order_no: string;
          service_type: string;
          customer_name: string;
          final_amount_rm: number;
        }>) ?? [];

      if (count === 0) {
        return `${tech} completed 0 jobs (${windowMyt}).`;
      }
      const lines = jobs.map(
        (j) =>
          `• ${j.order_no} — ${j.service_type} for ${j.customer_name} (RM ${Number(j.final_amount_rm).toFixed(2)})`
      );
      return `${tech} completed ${count} job${count === 1 ? "" : "s"} (${windowMyt}), totaling RM ${totalRm}:\n${lines.join("\n")}`;
    }

    case "get_technician_leaderboard": {
      const windowMyt = String(result.window_myt ?? "");
      const avg = Number(result.team_average_completed ?? 0);
      const board =
        (result.leaderboard as Array<{
          technician: string;
          branch: string;
          jobs_completed: number;
          active_open_jobs: number;
          total_revenue_rm: number;
          postponed_orders: number;
        }>) ?? [];

      if (board.length === 0) {
        return `No technician performance records found (${windowMyt}).`;
      }
      const lines = board.map(
        (r, i) =>
          `${i + 1}. ${r.technician} (${r.branch}) — ${r.jobs_completed} completed, ${r.active_open_jobs} active, RM ${Number(r.total_revenue_rm).toFixed(2)}`
      );
      return `Technician leaderboard (${windowMyt}, team avg: ${avg} completed):\n${lines.join("\n")}`;
    }

    case "get_daily_summary": {
      const dateStr = String(result.date_myt ?? "Today");
      const count = Number(result.completed_count ?? 0);
      const rev = Number(result.total_revenue_rm ?? 0).toFixed(2);
      const jobs =
        (result.completed_jobs as Array<{
          order_no: string;
          service_type: string;
          technician: string;
          final_amount_rm: number;
        }>) ?? [];

      if (count === 0) {
        return `0 jobs completed on ${dateStr} (MYT).`;
      }
      const lines = jobs.map(
        (j) =>
          `• ${j.order_no} — ${j.service_type} (${j.technician}, RM ${Number(j.final_amount_rm).toFixed(2)})`
      );
      return `${count} job${count === 1 ? "" : "s"} completed on ${dateStr} (MYT), totaling RM ${rev}:\n${lines.join("\n")}`;
    }

    case "get_flagged_orders": {
      const count = Number(result.flagged_count ?? 0);
      const orders =
        (result.orders as Array<{
          order_no: string;
          technician: string;
          flags: Array<{ code: string; message: string }>;
        }>) ?? [];

      if (count === 0) {
        return "No completed orders currently have supervisor flags.";
      }
      const lines = orders.map((o) => {
        const flagSummary = o.flags.map((f) => f.message).join("; ");
        return `• ${o.order_no} (${o.technician}) — ${flagSummary}`;
      });
      return `${count} flagged order${count === 1 ? "" : "s"} found:\n${lines.join("\n")}`;
    }

    case "get_orders_by_status": {
      const status = String(result.status ?? "");
      const count = Number(result.count ?? 0);
      const orders =
        (result.orders as Array<{
          order_no: string;
          customer_name: string;
          service_type: string;
          technician: string;
        }>) ?? [];

      if (count === 0) {
        return `No orders found with status "${status}".`;
      }
      const lines = orders.map(
        (o) =>
          `• ${o.order_no} — ${o.customer_name} (${o.service_type}, Tech: ${o.technician})`
      );
      return `${count} order${count === 1 ? "" : "s"} in "${status}" status:\n${lines.join("\n")}`;
    }

    default:
      return "Retrieved live operational records.";
  }
}

function formatToolResultsFallback(collected: CollectedToolResult[]): string {
  return collected.map(formatSingleToolFallback).join("\n\n");
}

async function executeWithModel(params: {
  ai: GoogleGenAI;
  model: string;
  question: string;
  systemInstruction: string;
  provider: OpsDataProvider;
  now: Date;
}): Promise<AiQueryResult> {
  const { ai, model, question, systemInstruction, provider, now } = params;

  const contents: Content[] = [
    {
      role: "user",
      parts: [{ text: question }],
    },
  ];

  const toolsUsed: string[] = [];
  const toolTraces: ToolTrace[] = [];
  const collectedResults: CollectedToolResult[] = [];
  const MAX_TOOL_ROUNDS = 2;
  const ROUTING_TIMEOUT_MS = 10_000;
  const SYNTHESIS_TIMEOUT_MS = 9_000;
  const thinkingConfig =
    model.startsWith("gemini-4-") || model === "gemini-helium"
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : undefined;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const isSynthesisRound = collectedResults.length > 0;
    const timeoutMs = isSynthesisRound
      ? SYNTHESIS_TIMEOUT_MS
      : ROUTING_TIMEOUT_MS;

    let response;
    try {
      response = await withTimeout(
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            temperature: 0.2,
            maxOutputTokens: 512,
            ...(thinkingConfig ? { thinkingConfig } : {}),
            tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
          },
        }),
        timeoutMs
      );
    } catch (err) {
      // Never discard already-fetched live operational data if Round 2 is slow or rate-limited
      if (collectedResults.length > 0) {
        return {
          answer: formatToolResultsFallback(collectedResults),
          tools_used: Array.from(new Set(toolsUsed)),
          tool_traces: toolTraces,
          model: `${model} (fast-fallback)`,
          timestamp_myt: formatMytDateTime(now),
        };
      }
      throw err;
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const finalText =
        response.text?.trim() ||
        (collectedResults.length > 0
          ? formatToolResultsFallback(collectedResults)
          : "I couldn't generate an operational answer for that query. Please try rephrasing.");
      return {
        answer: finalText,
        tools_used: Array.from(new Set(toolsUsed)),
        tool_traces: toolTraces,
        model,
        timestamp_myt: formatMytDateTime(now),
      };
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const executed = await Promise.all(
      functionCalls.map(async (call) => {
        const toolName = call.name ?? "unknown";
        const args = (call.args ?? {}) as Record<string, unknown>;
        const result = await executeDeterministicOpsQuery(
          toolName,
          args,
          provider,
          now
        );
        return { toolName, args, result };
      })
    );

    const responseParts = [];
    for (const item of executed) {
      toolsUsed.push(item.toolName);
      toolTraces.push({ tool: item.toolName, args: item.args });
      collectedResults.push({
        tool: item.toolName,
        args: item.args,
        result: item.result,
      });
      responseParts.push({
        functionResponse: {
          name: item.toolName,
          response: item.result,
        },
      });
    }

    contents.push({
      role: "user",
      parts: responseParts,
    });
  }

  try {
    const finalRes = await withTimeout(
      ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature: 0.2,
          maxOutputTokens: 512,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      }),
      SYNTHESIS_TIMEOUT_MS
    );

    return {
      answer:
        finalRes.text?.trim() || formatToolResultsFallback(collectedResults),
      tools_used: Array.from(new Set(toolsUsed)),
      tool_traces: toolTraces,
      model,
      timestamp_myt: formatMytDateTime(now),
    };
  } catch {
    return {
      answer: formatToolResultsFallback(collectedResults),
      tools_used: Array.from(new Set(toolsUsed)),
      tool_traces: toolTraces,
      model: `${model} (fast-fallback)`,
      timestamp_myt: formatMytDateTime(now),
    };
  }
}

/**
 * Natural-Language Orchestration Layer (Gemini API).
 * Delegates all data retrieval and calculations to deterministic functions in src/lib/ops-queries.ts.
 * Includes automatic failover when the primary model returns 503 UNAVAILABLE or times out,
 * and preserves already-fetched deterministic data if final synthesis times out.
 */
export async function runAiOperationsQuery(
  question: string,
  provider: OpsDataProvider = defaultOpsDataProvider,
  now: Date = new Date()
): Promise<AiQueryResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Add it to .env.local."
    );
  }

  const primaryModel = (process.env.GEMINI_MODEL || "gemini-helium").trim();
  const configuredFallback = (
    process.env.GEMINI_FALLBACK_MODEL || "gemini-4-hydrogen"
  ).trim();

  const candidateModels = Array.from(
    new Set(
      [
        primaryModel,
        configuredFallback,
        "gemini-4-hydrogen",
        "gemini-3.8-flash",
        "gemini-3-flash-preview",
      ].filter(Boolean)
    )
  );

  const ai = new GoogleGenAI({ apiKey });
  const systemInstruction = buildSystemInstruction(now);

  let lastError: unknown = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    try {
      return await executeWithModel({
        ai,
        model,
        question,
        systemInstruction,
        provider,
        now,
      });
    } catch (err) {
      lastError = err;
      if (isRateLimitError(err)) {
        throw new AiRateLimitError(
          "AI Assistant is temporarily rate-limited (429). Please wait a few seconds and try again."
        );
      }
      const hasNext = i < candidateModels.length - 1;
      if (hasNext && isFailoverEligibleError(err)) {
        console.warn(
          `[AI Query] Model "${model}" unavailable/slow, failing over to "${candidateModels[i + 1]}".`
        );
        continue;
      }
      break;
    }
  }

  if (isFailoverEligibleError(lastError)) {
    throw new AiServiceUnavailableError(
      "AI model is temporarily experiencing high demand (503). Please retry in a few seconds."
    );
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to execute AI operations query.");
}
