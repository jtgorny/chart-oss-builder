import { isCompatibleOverrideValue } from "@/lib/recommendations";
import type { OverrideField } from "@/types";

type ChartMeta = {
  chartName?: string;
  repoName?: string;
  description?: string;
  version?: string;
};

type AIHintResponse = {
  items: Array<{
    path: string;
    priority: number;
    reason: string;
    exampleValue?: unknown;
    alternatives?: unknown[];
  }>;
};

function areEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function dedupeValues(values: unknown[]): unknown[] {
  const seen = new Set<string>();
  const output: unknown[] = [];

  for (const value of values) {
    const key = JSON.stringify(value);
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(value);
  }

  return output;
}

function normalizeAlternativeValues(
  field: OverrideField,
  values: unknown[],
  exampleValue: unknown
): unknown[] | undefined {
  const compatible = dedupeValues(
    values.filter((value) => isCompatibleOverrideValue(field, value) && !areEqual(value, exampleValue))
  ).slice(0, 3);

  return compatible.length > 0 ? compatible : undefined;
}

function buildPrompt(fields: OverrideField[], chartMeta: ChartMeta): string {
  const fieldBlock = fields
    .map(
      (field, index) =>
        `${index + 1}. path=${field.path}; category=${field.category}; type=${field.type}; label=${
          field.label
        }; description=${field.description ?? ""}; default=${JSON.stringify(
          field.defaultValue ?? null
        )}; enum=${JSON.stringify(field.enumValues ?? [])}`
    )
    .join("\n");

  return [
    "You are ranking helm values override fields for operational usefulness.",
    "Return only JSON with schema:",
    "{\"items\":[{\"path\":\"...\",\"priority\":1,\"reason\":\"...\",\"exampleValue\":...,\"alternatives\":[...]}]}",
    "Rules:",
    "- Select at most 20 fields from provided candidates only.",
    "- Prioritize production-impacting fields: networking, scaling, resources, security, image/version.",
    "- Keep reason concise (<= 100 chars).",
    "- exampleValue is optional, but preferred when a concrete safe override is obvious.",
    "- alternatives is optional and should contain at most 3 JSON values matching the field type.",
    "- Do not suggest secrets, tokens, passwords, hostnames that imply ownership, or environment-specific IDs.",
    "",
    `Chart: ${chartMeta.chartName ?? "unknown"} / Repo: ${chartMeta.repoName ?? "unknown"}`,
    `Description: ${chartMeta.description ?? "n/a"}`,
    `Version: ${chartMeta.version ?? "n/a"}`,
    "",
    "Candidates:",
    fieldBlock
  ].join("\n");
}

function validateAndApplyHints(
  fields: OverrideField[],
  response: AIHintResponse
): OverrideField[] {
  const availablePaths = new Set(fields.map((field) => field.path));
  const selected = response.items
    .filter((item) => availablePaths.has(item.path))
    .sort((a, b) => a.priority - b.priority);

  if (selected.length === 0) return fields;

  const rankedMap = new Map(selected.map((item, index) => [item.path, index]));
  const itemMap = new Map(selected.map((item) => [item.path, item]));

  return [...fields]
    .sort((a, b) => {
      const aRank = rankedMap.get(a.path);
      const bRank = rankedMap.get(b.path);
      if (aRank !== undefined && bRank !== undefined) return aRank - bRank;
      if (aRank !== undefined) return -1;
      if (bRank !== undefined) return 1;
      if (b.score === a.score) return a.path.localeCompare(b.path);
      return b.score - a.score;
    })
    .slice(0, 30)
    .map((field) => {
      const item = itemMap.get(field.path);
      const exampleValue =
        item && isCompatibleOverrideValue(field, item.exampleValue)
          ? item.exampleValue
          : field.exampleValue;
      const aiAlternatives = Array.isArray(item?.alternatives) ? item.alternatives : [];

      return {
        ...field,
        aiHint: item?.reason ?? field.aiHint,
        exampleValue,
        alternativeValues: normalizeAlternativeValues(
          field,
          [...aiAlternatives, ...(field.alternativeValues ?? [])],
          exampleValue
        )
      };
    });
}

export async function applyAIHints(input: {
  fields: OverrideField[];
  chartMeta: ChartMeta;
}): Promise<{
  fields: OverrideField[];
  aiStatus: "enabled" | "fallback";
  aiNotice?: string;
}> {
  if (input.fields.length === 0) {
    return { fields: input.fields, aiStatus: "fallback", aiNotice: "No fields available." };
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return {
      fields: input.fields,
      aiStatus: "fallback",
      aiNotice: "AI hints unavailable (missing OPENAI_API_KEY); using deterministic recommendations."
    };
  }

  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  const candidates = input.fields.slice(0, 40);
  const controller = new AbortController();
  const timeoutMs = 15_000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Rank helm values override paths for production setup impact. Output valid JSON only."
          },
          {
            role: "user",
            content: buildPrompt(candidates, input.chartMeta)
          }
        ]
      })
    });

    if (!response.ok) {
      return {
        fields: input.fields,
        aiStatus: "fallback",
        aiNotice: `AI hints unavailable (HTTP ${response.status}); using deterministic recommendations.`
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      return {
        fields: input.fields,
        aiStatus: "fallback",
        aiNotice: "AI hints unavailable (provider returned empty content); using deterministic recommendations."
      };
    }

    const parsed = JSON.parse(content) as AIHintResponse;
    if (!parsed || !Array.isArray(parsed.items)) {
      return {
        fields: input.fields,
        aiStatus: "fallback",
        aiNotice: "AI hints unavailable (provider returned invalid JSON shape); using deterministic recommendations."
      };
    }

    return {
      fields: validateAndApplyHints(input.fields, parsed),
      aiStatus: "enabled"
    };
  } catch (error) {
    const message =
      error instanceof DOMException && error.name === "AbortError"
        ? `request timed out after ${timeoutMs / 1000}s`
        : error instanceof Error
          ? error.message
          : "unknown error from AI provider";
    return {
      fields: input.fields,
      aiStatus: "fallback",
      aiNotice: `AI hints unavailable (${message}); using deterministic recommendations.`
    };
  } finally {
    clearTimeout(timeout);
  }
}
