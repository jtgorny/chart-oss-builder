import { applyAIHints } from "@/lib/ai-hints";
import type { OverrideField } from "@/types";
import { afterEach, describe, expect, test, vi } from "vitest";

const fields: OverrideField[] = [
  {
    path: "ingress.enabled",
    label: "Ingress Enabled",
    type: "boolean",
    required: false,
    defaultValue: false,
    exampleValue: true,
    alternativeValues: [false],
    score: 25,
    category: "network"
  },
  {
    path: "service.type",
    label: "Service Type",
    type: "string",
    required: false,
    defaultValue: "ClusterIP",
    enumValues: ["ClusterIP", "NodePort", "LoadBalancer"],
    exampleValue: "LoadBalancer",
    alternativeValues: ["ClusterIP", "NodePort"],
    score: 20,
    category: "network"
  }
];

afterEach(() => {
  vi.restoreAllMocks();
});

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
    expect(result.aiNotice).toContain("missing OPENAI_API_KEY");

    if (previous) process.env.OPENAI_API_KEY = previous;
  });

  test("treats blank OPENAI_API_KEY as missing", async () => {
    const previous = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "   ";

    const result = await applyAIHints({
      fields,
      chartMeta: { chartName: "nginx", repoName: "bitnami", version: "1.0.0" }
    });

    expect(result.aiStatus).toBe("fallback");
    expect(result.aiNotice).toContain("missing OPENAI_API_KEY");

    if (previous) process.env.OPENAI_API_KEY = previous;
    else delete process.env.OPENAI_API_KEY;
  });

  test("applies AI ranking plus example overrides and alternatives", async () => {
    const previous = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "test-key";

    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [
                    {
                      path: "service.type",
                      priority: 1,
                      reason: "Public service exposure choice.",
                      exampleValue: "LoadBalancer",
                      alternatives: ["NodePort", "ClusterIP"]
                    }
                  ]
                })
              }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await applyAIHints({
      fields,
      chartMeta: { chartName: "nginx", repoName: "bitnami", version: "1.0.0" }
    });

    expect(result.aiStatus).toBe("enabled");
    expect(result.fields[0]?.path).toBe("service.type");
    expect(result.fields[0]?.aiHint).toContain("Public service exposure");
    expect(result.fields[0]?.exampleValue).toBe("LoadBalancer");
    expect(result.fields[0]?.alternativeValues).toEqual(["NodePort", "ClusterIP"]);

    if (previous) process.env.OPENAI_API_KEY = previous;
    else delete process.env.OPENAI_API_KEY;
  });
});
