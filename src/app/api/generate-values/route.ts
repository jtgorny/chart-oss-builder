import { getClientKey } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  buildChangedSubset,
  collectChangedPaths,
  deepMerge,
  dumpYaml,
  lintYamlDocument,
  parseYaml
} from "@/lib/yaml-utils";
import type { GenerateValuesRequest, GenerateValuesResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const bodySchema: z.ZodType<GenerateValuesRequest> = z.object({
  baseValuesYaml: z.string(),
  overrides: z.record(z.string(), z.unknown())
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const clientKey = getClientKey(request);
  const rateLimit = checkRateLimit(`generate:${clientKey}`, 90, 60_000);
  if (!rateLimit.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } }
    );
  }

  const requestBody = await request.json();
  const parsedBody = bodySchema.safeParse(requestBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid request body.", details: parsedBody.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const baseValuesObject = parseYaml(parsedBody.data.baseValuesYaml);
    const overrideOnly = buildChangedSubset(baseValuesObject, parsedBody.data.overrides);
    const merged = deepMerge(baseValuesObject, overrideOnly);
    const overridesYaml = dumpYaml(overrideOnly);
    const mergedYaml = dumpYaml(merged);
    const overridesLint = lintYamlDocument(overridesYaml, { requireObjectRoot: true });
    const mergedLint = lintYamlDocument(mergedYaml, { requireObjectRoot: true });
    const response: GenerateValuesResponse = {
      overridesYaml,
      mergedYaml,
      changedPaths: collectChangedPaths(overrideOnly),
      lint: {
        overrides: overridesLint,
        merged: mergedLint
      }
    };
    return NextResponse.json(response);
  } catch {
    return NextResponse.json(
      { error: "Unable to generate values from the provided payload." },
      { status: 400 }
    );
  }
}
