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

  test("derives example overrides and alternatives for common operational fields", () => {
    const valuesObject = {
      service: { type: "ClusterIP" },
      replicaCount: 1,
      resources: {}
    };

    const valuesSchema = {
      type: "object",
      properties: {
        service: {
          type: "object",
          properties: {
            type: {
              type: "string",
              enum: ["ClusterIP", "NodePort", "LoadBalancer"],
              default: "ClusterIP"
            }
          }
        },
        replicaCount: { type: "integer", default: 1 },
        resources: {
          type: "object",
          properties: {
            limits: { type: "object" }
          }
        }
      }
    };

    const result = buildOverrideFields({ valuesObject, valuesSchema });
    const serviceType = result.allFields.find((field) => field.path === "service.type");
    const replicaCount = result.allFields.find((field) => field.path === "replicaCount");
    const resources = result.allFields.find((field) => field.path === "resources");

    expect(serviceType?.exampleValue).toBe("LoadBalancer");
    expect(serviceType?.alternativeValues).toContain("ClusterIP");
    expect(serviceType?.alternativeValues).toContain("NodePort");
    expect(replicaCount?.exampleValue).toBe(2);
    expect(resources?.exampleValue).toEqual({
      limits: { cpu: "500m", memory: "512Mi" },
      requests: { cpu: "250m", memory: "256Mi" }
    });
  });

  test("prefers operational fields over noisy override metadata", () => {
    const valuesObject = {
      service: { type: "ClusterIP" },
      fullnameOverride: "",
      commonLabels: {}
    };

    const valuesSchema = {
      type: "object",
      properties: {
        service: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["ClusterIP", "NodePort", "LoadBalancer"] }
          }
        },
        fullnameOverride: { type: "string" },
        commonLabels: {
          type: "object",
          properties: {
            owner: { type: "string" }
          }
        }
      }
    };

    const result = buildOverrideFields({ valuesObject, valuesSchema });
    const serviceTypeRank = result.allFields.findIndex((field) => field.path === "service.type");
    const fullnameOverrideRank = result.allFields.findIndex(
      (field) => field.path === "fullnameOverride"
    );

    expect(serviceTypeRank).toBeGreaterThanOrEqual(0);
    expect(fullnameOverrideRank).toBeGreaterThanOrEqual(0);
    expect(serviceTypeRank).toBeLessThan(fullnameOverrideRank);
  });

  test("falls back to values.yaml derived fields when schema is missing", () => {
    const valuesObject = { resources: { limits: { cpu: "250m" } }, service: { port: 80 } };
    const result = buildOverrideFields({ valuesObject });

    expect(result.allFields.length).toBeGreaterThan(0);
    expect(result.allFields.some((field) => field.path === "resources.limits.cpu")).toBe(true);
    expect(result.allFields.some((field) => field.path === "service.port")).toBe(true);
  });
});
