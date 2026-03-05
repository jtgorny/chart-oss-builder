import {
  buildChangedSubset,
  collectChangedPaths,
  deepMerge,
  dumpYaml,
  lintYamlDocument,
  parseYaml
} from "@/lib/yaml-utils";
import { describe, expect, test } from "vitest";

describe("yaml-utils", () => {
  test("deepMerge merges nested objects and replaces arrays", () => {
    const base = {
      replicaCount: 1,
      service: { type: "ClusterIP", ports: [80] }
    };
    const override = {
      replicaCount: 2,
      service: { ports: [443] }
    };

    const merged = deepMerge(base, override) as {
      replicaCount: number;
      service: { type: string; ports: number[] };
    };
    expect(merged.replicaCount).toBe(2);
    expect(merged.service.type).toBe("ClusterIP");
    expect(merged.service.ports).toEqual([443]);
  });

  test("buildChangedSubset only includes changed keys", () => {
    const base = {
      ingress: { enabled: false, hostname: "old.local" },
      replicaCount: 1
    };
    const override = {
      ingress: { enabled: true, hostname: "old.local" },
      replicaCount: 1
    };

    const changed = buildChangedSubset(base, override);
    expect(changed).toEqual({ ingress: { enabled: true } });
    expect(collectChangedPaths(changed)).toEqual(["ingress.enabled"]);
  });

  test("parseYaml and dumpYaml roundtrip", () => {
    const source = "service:\n  type: ClusterIP\n";
    const parsed = parseYaml(source);
    const dumped = dumpYaml(parsed);
    expect(dumped).toContain("service:");
  });

  test("lintYamlDocument validates root mapping and syntax", () => {
    const ok = lintYamlDocument("service:\n  type: ClusterIP\n", {
      requireObjectRoot: true
    });
    expect(ok.ok).toBe(true);

    const badRoot = lintYamlDocument("- a\n- b\n", {
      requireObjectRoot: true
    });
    expect(badRoot.ok).toBe(false);

    const badSyntax = lintYamlDocument("service: [bad", {
      requireObjectRoot: true
    });
    expect(badSyntax.ok).toBe(false);
  });
});
