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
  }>;
};

function buildPrompt(fields: OverrideField[], chartMeta: ChartMeta): string {
  const fieldBlock = fields
    .map(
      (field, index) =>
        `${index + 1}. path=${field.path}; category=${field.category}; type=${field.type}; label=${
          field.label
        }; description=${field.description ?? ""}`
    )
    .join("\n");

  return [
    "You are ranking helm values override fields for operational usefulness.",
    "Return only JSON with schema: {\"items\":[{\"path\":\"...\",\"priority\":1,\"reason\":\"...\"}]}",
    "Rules:",
    "- Select at most 20 fields from provided candidates only.",
    "- Prioritize production-impacting fields: networking, scaling, resources, security, image/version.",
    "- Keep reason concise (<= 100 chars).",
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
  const hintMap = new Map(selected.map((item) => [item.path, item.reason]));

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
    .map((field) => ({
      ...field,
      aiHint: hintMap.get(field.path) ?? field.aiHint
    }));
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

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      fields: input.fields,
      aiStatus: "fallback",
      aiNotice: "AI hints unavailable; using deterministic recommendations."
    };
  }

  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  const candidates = input.fields.slice(0, 40);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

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
        aiNotice: "AI hints unavailable; using deterministic recommendations."
      };
    }

    const parsed = JSON.parse(content) as AIHintResponse;
    if (!parsed || !Array.isArray(parsed.items)) {
      return {
        fields: input.fields,
        aiStatus: "fallback",
        aiNotice: "AI hints unavailable; using deterministic recommendations."
      };
    }

    return {
      fields: validateAndApplyHints(input.fields, parsed),
      aiStatus: "enabled"
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "unknown error from AI provider";
    return {
      fields: input.fields,
      aiStatus: "fallback",
      aiNotice: `AI hints unavailable (${message}); using deterministic recommendations.`
    };
  } finally {
    clearTimeout(timeout);
  }
}

