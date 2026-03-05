import { getHelmChartDetails } from "@/lib/artifacthub";
import { getClientKey, jsonLog } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const paramsSchema = z.object({
  repoName: z.string().min(1),
  packageName: z.string().min(1)
});

type RouteContext = {
  params: Promise<{
    repoName: string;
    packageName: string;
  }>;
};

export async function GET(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const clientKey = getClientKey(request);
  const rateLimit = checkRateLimit(`detail:${clientKey}`, 90, 60_000);
  if (!rateLimit.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } }
    );
  }

  const parsedParams = paramsSchema.safeParse(await context.params);
  if (!parsedParams.success) {
    return NextResponse.json(
      { error: "Invalid route parameters.", details: parsedParams.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const details = await getHelmChartDetails(
      parsedParams.data.repoName,
      parsedParams.data.packageName
    );
    return NextResponse.json(details, {
      headers: {
        "Cache-Control": "private, max-age=300"
      }
    });
  } catch (error) {
    jsonLog("artifacthub_detail_error", {
      message: error instanceof Error ? error.message : "unknown error",
      repoName: parsedParams.data.repoName,
      packageName: parsedParams.data.packageName
    });
    return NextResponse.json(
      { error: "Unable to load chart details from Artifact Hub." },
      { status: 502 }
    );
  }
}
