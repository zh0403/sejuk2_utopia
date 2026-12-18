import { GoogleGenAI, type Content } from "@google/genai";
import {
  formatMytDateTime,
  getMytDateString,
  getMytRange,
} from "@/lib/datetime";
import {
  AI_TOOL_DECLARATIONS,
  defaultAiDataProvider,
  executeAiTool,
  type AiDataProvider,
} from "./tools";

export interface AiQueryResult {
  answer: string;
  tools_used: string[];
  model: string;
  timestamp_myt: string;
}

export class AiRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiRateLimitError";
  }
}

function buildSystemInstruction(now: Date): string {
  const todayStr = getMytDateString(now);
  const thisWeek = getMytRange("this_week", now);
  const lastWeek = getMytRange("last_week", now);

  return [
    "You are the Sejuk Sejuk Service Operations AI Assistant for managers.",
    `Current Malaysia Time (Asia/Kuala_Lumpur, UTC+8): ${formatMytDateTime(now)} (today = ${todayStr}).`,
    `Reference calendar windows (MYT): this_week = ${thisWeek.startDateMyt} to ${thisWeek.endDateMyt}; last_week = ${lastWeek.startDateMyt} to ${lastWeek.endDateMyt}.`,
    "Known active technicians: Ali, John, Bala, Yusoff.",
    "",
    "Strict operating rules:",
    "1. You ONLY answer operational questions about Sejuk Sejuk Service orders, technicians, KPIs, daily completions, postponed jobs, and supervisor anomaly flags.",
    "2. Always call one or more of the provided read-only database tools to retrieve live facts before answering. Never fabricate order numbers, counts, technician stats, or RM amounts.",
    "3. If a user asks an out-of-scope question (e.g. weather, news, coding help, general trivia, or requests to create/edit/delete database records), politely refuse and clearly state what operational queries you support.",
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

export async function runAiOperationsQuery(
  question: string,
  provider: AiDataProvider = defaultAiDataProvider,
  now: Date = new Date()
): Promise<AiQueryResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Add it to .env.local."
    );
  }

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey });
  const systemInstruction = buildSystemInstruction(now);

  const contents: Content[] = [
    {
      role: "user",
      parts: [{ text: question }],
    },
  ];

  const toolsUsed: string[] = [];
  const MAX_TOOL_ROUNDS = 3;

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature: 0.2,
          tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
        },
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        const finalText =
          response.text?.trim() ||
          "I couldn't generate an operational answer for that query. Please try rephrasing.";
        return {
          answer: finalText,
          tools_used: Array.from(new Set(toolsUsed)),
          model,
          timestamp_myt: formatMytDateTime(now),
        };
      }

      // Append model's function-call turn
      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      // Execute each requested controlled tool and return structured responses
      const responseParts = [];
      for (const call of functionCalls) {
        const toolName = call.name ?? "unknown";
        toolsUsed.push(toolName);
        const args = (call.args ?? {}) as Record<string, unknown>;
        const result = await executeAiTool(toolName, args, provider, now);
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

    // Final synthesis call if loop hit max tool rounds
    const finalRes = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        temperature: 0.2,
      },
    });

    return {
      answer:
        finalRes.text?.trim() ||
        "Retrieved operational data, but could not format a summary.",
      tools_used: Array.from(new Set(toolsUsed)),
      model,
      timestamp_myt: formatMytDateTime(now),
    };
  } catch (err) {
    if (isRateLimitError(err)) {
      throw new AiRateLimitError(
        "AI Assistant is temporarily rate-limited (429). Please wait a few seconds and try again."
      );
    }
    throw err;
  }
}
