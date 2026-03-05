import yaml from "js-yaml";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseYaml(value: string): unknown {
  if (!value.trim()) return {};
  return yaml.load(value) ?? {};
}

export type YamlLintResult = {
  ok: boolean;
  message: string;
};

export function lintYamlDocument(
  value: string,
  options?: { requireObjectRoot?: boolean }
): YamlLintResult {
  try {
    const parsed = parseYaml(value);
    if (
      options?.requireObjectRoot &&
      (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
    ) {
      return {
        ok: false,
        message: "YAML root must be a mapping/object."
      };
    }
    return { ok: true, message: "YAML is valid." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid YAML.";
    return { ok: false, message };
  }
}

export function dumpYaml(value: unknown): string {
  return yaml.dump(value, {
    lineWidth: -1,
    noRefs: true,
    sortKeys: true
  });
}

export function deepMerge(base: unknown, override: unknown): unknown {
  if (Array.isArray(base) && Array.isArray(override)) return override;
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return override;
  }

  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (key in base) {
      merged[key] = deepMerge((base as Record<string, unknown>)[key], value);
      continue;
    }
    merged[key] = value;
  }
  return merged;
}

function areEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function buildChangedSubset(
  base: unknown,
  override: unknown
): Record<string, unknown> {
  if (!isPlainObject(override)) return {};

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(override)) {
    const baseValue =
      isPlainObject(base) && key in base
        ? (base as Record<string, unknown>)[key]
        : undefined;

    if (isPlainObject(value)) {
      const nested = buildChangedSubset(baseValue, value);
      if (Object.keys(nested).length > 0) output[key] = nested;
      continue;
    }

    if (!areEqual(baseValue, value)) output[key] = value;
  }

  return output;
}

export function collectChangedPaths(
  changed: unknown,
  prefix = ""
): string[] {
  if (!isPlainObject(changed)) return [];
  const paths: string[] = [];
  for (const [key, value] of Object.entries(changed)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value)) {
      const nested = collectChangedPaths(value, path);
      if (nested.length === 0) {
        paths.push(path);
      } else {
        paths.push(...nested);
      }
      continue;
    }
    paths.push(path);
  }
  return paths.sort();
}
