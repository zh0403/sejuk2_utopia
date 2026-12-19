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
  const MAX_TOOL_ROUNDS = 2;
  const CALL_TIMEOUT_MS = 15_000;
  const thinkingConfig =
    model.startsWith("gemini-4-") || model === "gemini-helium"
      ? { thinkingLevel: ThinkingLevel.LOW }
      : undefined;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature: 0.2,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
        },
      }),
      CALL_TIMEOUT_MS
    );

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const finalText =
        response.text?.trim() ||
        "I couldn't generate an operational answer for that query. Please try rephrasing.";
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

    const responseParts = [];
    for (const call of functionCalls) {
      const toolName = call.name ?? "unknown";
      const args = (call.args ?? {}) as Record<string, unknown>;
      toolsUsed.push(toolName);
      toolTraces.push({ tool: toolName, args });

      const result = await executeDeterministicOpsQuery(
        toolName,
        args,
        provider,
        now
      );
      responseParts.push({
        functionResponse: {
          name: toolName,
          response: result,
        },
      });
    }

    contents.push({
      role: "user",
      parts: responseParts,
    });
  }

  const finalRes = await withTimeout(
    ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        temperature: 0.2,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    }),
    CALL_TIMEOUT_MS
  );

  return {
    answer:
      finalRes.text?.trim() ||
      "Retrieved operational data, but could not format a summary.",
    tools_used: Array.from(new Set(toolsUsed)),
    tool_traces: toolTraces,
    model,
    timestamp_myt: formatMytDateTime(now),
  };
}

/**
 * Natural-Language Orchestration Layer (Gemini API).
 * Delegates all data retrieval and calculations to deterministic functions in src/lib/ops-queries.ts.
 * Includes automatic failover when the primary model returns 503 UNAVAILABLE or times out.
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

  const primaryModel = (
    process.env.GEMINI_MODEL || "gemini-helium"
  ).trim();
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
