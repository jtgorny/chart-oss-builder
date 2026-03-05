const PATH_SEPARATOR = ".";

export function splitPath(path: string): string[] {
  return path
    .split(PATH_SEPARATOR)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

export function getValueAtPath(source: unknown, path: string): unknown {
  if (!path) return source;
  let current: unknown = source;
  for (const key of splitPath(path)) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function setValueAtPath(
  target: Record<string, unknown>,
  path: string,
  value: unknown
): void {
  const parts = splitPath(path);
  if (parts.length === 0) return;
  let current: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    const next = current[part];
    if (next === null || typeof next !== "object" || Array.isArray(next)) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
}

export function flattenObjectToPathMap(
  input: unknown,
  prefix = ""
): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return prefix ? { [prefix]: input } : {};
  }

  const output: Record<string, unknown> = {};
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length === 0 && prefix) {
    output[prefix] = {};
    return output;
  }

  for (const [key, value] of entries) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(output, flattenObjectToPathMap(value, path));
      continue;
    }
    output[path] = value;
  }

  return output;
}

export function pathMapToNestedObject(
  pathMap: Record<string, unknown>
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(pathMap)) {
    setValueAtPath(output, path, value);
  }
  return output;
}

export function titleFromPath(path: string): string {
  const last = splitPath(path).slice(-1)[0] ?? path;
  return last
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (char) => char.toUpperCase());
}

