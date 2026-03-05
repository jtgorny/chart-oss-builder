import { applyAIHints } from "@/lib/ai-hints";
import { getChartValuesAndSchema, getHelmChartDetails } from "@/lib/artifacthub";
import { getClientKey, jsonLog } from "@/lib/http";
import { buildOverrideFields } from "@/lib/recommendations";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseYaml } from "@/lib/yaml-utils";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const paramsSchema = z.object({
  repoName: z.string().uuid(),
  packageName: z.string().min(1)
});

const querySchema = z.object({
  chartName: z.string().optional(),
  repoName: z.string().optional(),
  description: z.string().optional()
});

type RouteContext = {
  params: Promise<{
    repoName: string;
    packageName: string;
  }>;
};

async function loadValuesWithFallback(input: {
  packageId: string;
  preferredVersion: string;
  repoName?: string;
  chartName?: string;
}): Promise<{
  valuesYaml: string;
  valuesSchema?: Record<string, unknown>;
  resolvedVersion: string;
  valuesNotice?: string;
}> {
  try {
    const preferred = await getChartValuesAndSchema(
      input.packageId,
      input.preferredVersion
    );
    return {
      ...preferred,
      resolvedVersion: input.preferredVersion
    };
  } catch (error) {
    if (!input.repoName || !input.chartName) throw error;

    const details = await getHelmChartDetails(input.repoName, input.chartName);
    const fallbackVersions = details.availableVersions
      .filter((version) => version !== input.preferredVersion)
      .slice(0, 12);

    for (const version of fallbackVersions) {
      try {
        const fallbackValues = await getChartValuesAndSchema(input.packageId, version);
        return {
          ...fallbackValues,
          resolvedVersion: version,
          valuesNotice: `Using values from ${version}; ${input.preferredVersion} failed to load.`
        };
      } catch {
        // Continue trying additional chart versions until one succeeds.
      }
    }

    throw error;
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const clientKey = getClientKey(request);
  const rateLimit = checkRateLimit(`config:${clientKey}`, 60, 60_000);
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
    const packageId = parsedParams.data.repoName;
    const requestedVersion = parsedParams.data.packageName;

    const valuesResult = await loadValuesWithFallback({
      packageId,
      preferredVersion: requestedVersion,
      repoName: parsedQuery.data.repoName,
      chartName: parsedQuery.data.chartName
    });

    let valuesObject: unknown = {};
    let valuesNotice = valuesResult.valuesNotice;
    try {
      valuesObject = parseYaml(valuesResult.valuesYaml);
    } catch {
      valuesNotice = valuesNotice
        ? `${valuesNotice} Also, YAML parsing failed so defaults were inferred from schema only.`
        : "YAML parsing failed for this chart version; defaults were inferred from schema only.";
    }
    const { allFields, recommendedFields } = buildOverrideFields({
      valuesObject,
      valuesSchema: valuesResult.valuesSchema
    });

    const aiResult = await applyAIHints({
      fields: recommendedFields,
      chartMeta: {
        chartName: parsedQuery.data.chartName,
        repoName: parsedQuery.data.repoName,
        description: parsedQuery.data.description,
        version: valuesResult.resolvedVersion
      }
    });

    return NextResponse.json(
      {
        packageId,
        version: valuesResult.resolvedVersion,
        valuesYaml: valuesResult.valuesYaml,
        valuesSchema: valuesResult.valuesSchema,
        recommendedFields: aiResult.fields,
        allFields,
        aiStatus: aiResult.aiStatus,
        aiNotice: aiResult.aiNotice,
        valuesNotice
      },
      {
        headers: {
          "Cache-Control": "private, max-age=300"
        }
      }
    );
  } catch (error) {
    jsonLog("chart_config_error", {
      packageId: parsedParams.data.repoName,
      version: parsedParams.data.packageName,
      message: error instanceof Error ? error.message : "unknown error"
    });
    return NextResponse.json(
      { error: "Unable to load chart values/schema configuration." },
      { status: 502 }
    );
  }
}
