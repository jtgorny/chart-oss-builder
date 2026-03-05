import {
  flattenObjectToPathMap,
  getValueAtPath,
  titleFromPath
} from "@/lib/path-utils";
import type { FieldCategory, OverrideField, OverrideFieldType } from "@/types";

type JsonSchema = {
  type?: string | string[];
  title?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  form?: boolean;
};

const KEYWORD_WEIGHTS: Array<{ pattern: RegExp; weight: number; category: FieldCategory }> = [
  { pattern: /(ingress|service|hostname|host|port|gateway|route)/i, weight: 20, category: "network" },
  { pattern: /(security|tls|rbac|secret|token|auth|certificate|policy)/i, weight: 18, category: "security" },
  { pattern: /(replica|autoscaling|hpa|minreplicas|maxreplicas|strategy)/i, weight: 17, category: "scaling" },
  { pattern: /(resource|cpu|memory|limit|request)/i, weight: 15, category: "resources" },
  { pattern: /(persistence|storage|volume|pvc|disk)/i, weight: 14, category: "storage" },
  { pattern: /(image|tag|pullpolicy|registry|repository)/i, weight: 14, category: "image" },
  { pattern: /(nodeselector|toleration|affinity|topology|priorityclass)/i, weight: 12, category: "scheduling" }
];

function normalizeType(rawType: string | string[] | undefined): OverrideFieldType {
  const value = Array.isArray(rawType) ? rawType[0] : rawType;
  if (value === "integer") return "integer";
  if (value === "number") return "number";
  if (value === "boolean") return "boolean";
  if (value === "array") return "array";
  if (value === "object") return "object";
  return "string";
}

function inferCategory(path: string): FieldCategory {
  for (const entry of KEYWORD_WEIGHTS) {
    if (entry.pattern.test(path)) return entry.category;
  }
  return "other";
}

function scoreField(field: OverrideField): number {
  let score = 0;

  if (field.required) score += 14;
  if (field.enumValues && field.enumValues.length > 0) score += 12;
  if (field.description) score += 6;

  switch (field.type) {
    case "boolean":
    case "integer":
    case "number":
    case "string":
      score += 8;
      break;
    case "array":
      score += 4;
      break;
    case "object":
      score += 3;
      break;
    default:
      score += 2;
  }

  for (const weight of KEYWORD_WEIGHTS) {
    if (weight.pattern.test(field.path)) score += weight.weight;
  }

  return score;
}

function createField(input: {
  path: string;
  type: OverrideFieldType;
  required: boolean;
  title?: string;
  description?: string;
  enumValues?: string[];
  defaultValue?: unknown;
}): OverrideField {
  const field: OverrideField = {
    path: input.path,
    label: input.title?.trim() || titleFromPath(input.path),
    description: input.description,
    type: input.type,
    required: input.required,
    enumValues: input.enumValues,
    defaultValue: input.defaultValue,
    score: 0,
    category: inferCategory(input.path)
  };

  field.score = scoreField(field);
  return field;
}

function extractFromSchemaRecursive(
  schema: JsonSchema,
  valuesObject: unknown,
  prefix = "",
  requiredKeys: string[] = []
): OverrideField[] {
  const fields: OverrideField[] = [];
  const properties = schema.properties ?? {};
  const currentRequired = schema.required ?? requiredKeys;

  for (const [key, propertySchema] of Object.entries(properties)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const type = normalizeType(propertySchema.type);
    const required = currentRequired.includes(key);
    const valueDefault = getValueAtPath(valuesObject, path);

    if (type === "object" && propertySchema.properties) {
      fields.push(
        ...extractFromSchemaRecursive(
          propertySchema,
          valuesObject,
          path,
          propertySchema.required ?? []
        )
      );
      continue;
    }

    fields.push(
      createField({
        path,
        type,
        required,
        title: propertySchema.title,
        description: propertySchema.description,
        enumValues: Array.isArray(propertySchema.enum)
          ? propertySchema.enum.map((value) => String(value))
          : undefined,
        defaultValue:
          propertySchema.default !== undefined ? propertySchema.default : valueDefault
      })
    );
  }

  return fields;
}

function extractFallbackFields(valuesObject: unknown): OverrideField[] {
  const pathMap = flattenObjectToPathMap(valuesObject);
  const fields: OverrideField[] = [];

  for (const [path, value] of Object.entries(pathMap)) {
    let type: OverrideFieldType = "string";
    if (typeof value === "boolean") type = "boolean";
    if (typeof value === "number") type = Number.isInteger(value) ? "integer" : "number";
    if (Array.isArray(value)) type = "array";
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      type = "object";
    }

    fields.push(
      createField({
        path,
        type,
        required: false,
        description: "Derived from values.yaml"
      })
    );
  }

  return fields;
}

export function buildOverrideFields(input: {
  valuesObject: unknown;
  valuesSchema?: Record<string, unknown>;
}): { allFields: OverrideField[]; recommendedFields: OverrideField[] } {
  const schema = input.valuesSchema as JsonSchema | undefined;

  let allFields: OverrideField[];
  if (schema && schema.properties && Object.keys(schema.properties).length > 0) {
    allFields = extractFromSchemaRecursive(schema, input.valuesObject);
  } else {
    allFields = extractFallbackFields(input.valuesObject);
  }

  allFields = allFields
    .filter((field) => field.path.length > 0)
    .sort((a, b) => {
      if (b.score === a.score) return a.path.localeCompare(b.path);
      return b.score - a.score;
    });

  const recommendedFields = allFields.slice(0, 30);
  return { allFields, recommendedFields };
}

