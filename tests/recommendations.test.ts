import { buildOverrideFields } from "@/lib/recommendations";
import { describe, expect, test } from "vitest";

describe("buildOverrideFields", () => {
  test("builds recommended fields from schema", () => {
    const valuesObject = {
      ingress: { enabled: false, hostname: "example.local" },
      replicaCount: 1,
      image: { tag: "1.0.0" }
    };

    const valuesSchema = {
      type: "object",
      properties: {
        ingress: {
          type: "object",
          properties: {
            enabled: { type: "boolean", description: "Enable ingress" },
            hostname: { type: "string" }
          }
        },
        replicaCount: { type: "integer" },
        image: {
          type: "object",
          properties: {
            tag: { type: "string" }
          }
        }
      }
    };

    const result = buildOverrideFields({ valuesObject, valuesSchema });
    expect(result.allFields.length).toBeGreaterThanOrEqual(4);
    expect(result.recommendedFields[0]?.path).toContain("ingress");
    expect(result.allFields.some((field) => field.path === "replicaCount")).toBe(true);
  });

  test("falls back to values.yaml derived fields when schema is missing", () => {
    const valuesObject = { resources: { limits: { cpu: "250m" } }, service: { port: 80 } };
    const result = buildOverrideFields({ valuesObject });

    expect(result.allFields.length).toBeGreaterThan(0);
    expect(result.allFields.some((field) => field.path === "resources.limits.cpu")).toBe(true);
    expect(result.allFields.some((field) => field.path === "service.port")).toBe(true);
  });
});

