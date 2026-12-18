import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/auth";
import {
  AiRateLimitError,
  AiServiceUnavailableError,
  runAiOperationsQuery,
} from "@/lib/ai/query-engine";

export const maxDuration = 60;

const querySchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "Please enter a question.")
    .max(500, "Question must be 500 characters or fewer."),
});

export async function POST(request: Request) {
  const auth = requireActor(request, ["Manager", "Admin"]);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const parsed = querySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid query payload.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = await runAiOperationsQuery(parsed.data.question);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AiRateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    if (err instanceof AiServiceUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    const message =
      err instanceof Error ? err.message : "Failed to run AI operations query.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
