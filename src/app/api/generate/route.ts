import { generatePackage, LlmError, type LlmErrorKind } from "@/lib/llm";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { formatZodError, GenerateInputSchema } from "@/lib/schemas";

// Room for the LLM time budget (80s across both attempts, see llm.ts) plus overhead.
export const maxDuration = 90;

const MAX_BODY_BYTES = 64 * 1024;

type ErrorBody = { error: string; details?: string[] };

function error(status: number, message: string, details?: string[], headers?: HeadersInit) {
  const body: ErrorBody = { error: message, ...(details && { details }) };
  return Response.json(body, { status, headers });
}

// Client-facing messages per failure kind. Raw provider errors never leave the server.
const LLM_ERRORS: Record<LlmErrorKind, [number, string]> = {
  config: [500, "The generator isn't configured yet. Please try again later."],
  timeout: [504, "The AI took too long to respond. Please try again."],
  provider_busy: [503, "The AI service is busy right now. Please try again in a minute."],
  provider: [502, "The AI service had a problem. Please try again."],
  invalid_output: [502, "The AI returned an unusable result. Please try again."],
};

export async function POST(request: Request) {
  const limit = rateLimit(clientIp(request.headers));
  if (!limit.ok) {
    return error(
      429,
      `Easy there — you've hit the limit of 10 generations a minute. Try again in ${limit.retryAfterSec}s.`,
      undefined,
      { "Retry-After": String(limit.retryAfterSec) },
    );
  }

  // Read as text so oversized bodies are rejected even without a Content-Length header.
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return error(413, "Request is too large.");

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return error(400, "Request body must be valid JSON.");
  }

  const parsed = GenerateInputSchema.safeParse(body);
  if (!parsed.success) {
    return error(400, "Please check your input.", formatZodError(parsed.error));
  }

  try {
    const result = await generatePackage(parsed.data);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof LlmError) {
      console.error(`[generate] ${err.kind}: ${err.message}`, err.cause);
      const [status, message] = LLM_ERRORS[err.kind];
      return error(status, message);
    }
    console.error("[generate] unexpected error", err);
    return error(500, "Something went wrong. Please try again.");
  }
}
