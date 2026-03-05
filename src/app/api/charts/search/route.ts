import { searchHelmCharts } from "@/lib/artifacthub";
import { getClientKey, jsonLog } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const querySchema = z.object({
  q: z.string().optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(60).default(20),
  sort: z.enum(["relevance", "stars", "last_updated"]).default("relevance"),
  verifiedPublisher: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value ? value === "true" : undefined)),
  official: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value ? value === "true" : undefined)),
  hasSchema: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value ? value === "true" : undefined))
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const clientKey = getClientKey(request);
  const rateLimit = checkRateLimit(`search:${clientKey}`, 60, 60_000);
  if (!rateLimit.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds)
        }
      }
    );
  }

  const parsedQuery = querySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries())
  );

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Invalid query parameters.", details: parsedQuery.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await searchHelmCharts(parsedQuery.data);
    return NextResponse.json(result.response, {
      headers: {
        "Cache-Control": "private, max-age=300"
      }
    });
  } catch (error) {
    jsonLog("artifacthub_search_error", {
      message: error instanceof Error ? error.message : "unknown error"
    });
    return NextResponse.json(
      { error: "Unable to search charts from Artifact Hub." },
      { status: 502 }
    );
  }
}
