import { applyAIHints } from "@/lib/ai-hints";
import type { OverrideField } from "@/types";
import { describe, expect, test } from "vitest";

const fields: OverrideField[] = [
  {
    path: "ingress.enabled",
    label: "Ingress Enabled",
    type: "boolean",
    required: false,
    score: 25,
    category: "network"
  },
  {
    path: "replicaCount",
    label: "Replica Count",
    type: "integer",
    required: false,
    score: 20,
    category: "scaling"
  }
];

describe("applyAIHints", () => {
  test("falls back when OPENAI_API_KEY is missing", async () => {
    const previous = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const result = await applyAIHints({
      fields,
      chartMeta: { chartName: "nginx", repoName: "bitnami", version: "1.0.0" }
    });

    expect(result.aiStatus).toBe("fallback");
    expect(result.fields).toEqual(fields);

    if (previous) process.env.OPENAI_API_KEY = previous;
  });
});

