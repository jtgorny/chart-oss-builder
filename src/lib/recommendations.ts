import {
  flattenObjectToPathMap,
  getValueAtPath,
  splitPath,
  titleFromPath
} from "@/lib/path-utils";
import type { FieldCategory, OverrideField, OverrideFieldType } from "@/types";

type JsonSchema = {
  type?: string | string[];
  title?: string;
  description?: string;
  default?: unknown;
  examples?: unknown[];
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

const EXACT_PATH_WEIGHTS: Array<{ pattern: RegExp; weight: number }> = [
  { pattern: /^service\.type$/i, weight: 26 },
  { pattern: /^service\.port$/i, weight: 18 },
  { pattern: /^ingress\.enabled$/i, weight: 24 },
  { pattern: /^ingress\.(host|hosts|hostname|className)$/i, weight: 20 },
  { pattern: /(^|\.)(replicaCount|replicas)$/i, weight: 22 },
  { pattern: /^autoscaling\.(enabled|minReplicas|maxReplicas|targetCPUUtilizationPercentage|targetMemoryUtilizationPercentage)$/i, weight: 22 },
  { pattern: /^resources($|\.requests$|\.limits$)/i, weight: 24 },
  { pattern: /^image\.(repository|tag|pullPolicy)$/i, weight: 21 },
  { pattern: /^persistence\.(enabled|size|storageClass)$/i, weight: 20 },
  { pattern: /(^|\.)(securityContext|podSecurityContext|containerSecurityContext)$/i, weight: 18 },
  { pattern: /(^|\.)(nodeSelector|tolerations|affinity)$/i, weight: 18 }
];

const ACTIONABLE_PATH_PATTERN =
  /(enabled|type|port|hostname|host|hosts|tag|repository|pullpolicy|storageclass|size|replica|autoscaling|minreplicas|maxreplicas|securitycontext|resources|nodeselector|tolerations|affinity)/i;

const NOISE_PATH_PATTERN =
  /(fullnameoverride|nameoverride|commonlabels|podlabels|selectorlabels|serviceaccount\.annotations|extraenv|extravolumes|extramounts|initcontainers|sidecars|test|tests|notes)/i;

const NOISE_DESCRIPTION_PATTERN = /(deprecated|example|testing only|internal use|do not use)/i;

const OPERATIONAL_OBJECT_PATTERN =
  /(^|\.)(resources|securityContext|podSecurityContext|containerSecurityContext|nodeSelector|affinity|tolerations)$/i;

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

export function isCompatibleOverrideValue(
  field: Pick<OverrideField, "type" | "enumValues">,
  value: unknown
): boolean {
  if (value === undefined) return false;

  if (field.enumValues && field.enumValues.length > 0) {
    return typeof value === "string" && field.enumValues.includes(value);
  }

  switch (field.type) {
    case "boolean":
      return typeof value === "boolean";
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
      return typeof value === "string";
    case "array":
      return Array.isArray(value);
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    default:
      return false;
  }
}

function buildCandidateSuggestions(field: OverrideField, schemaExamples: unknown[] = []): unknown[] {
  const path = field.path.toLowerCase();
  const candidates: unknown[] = [];

  for (const example of schemaExamples) {
    if (isCompatibleOverrideValue(field, example)) {
      candidates.push(example);
    }
  }

  if (field.enumValues && field.enumValues.length > 0) {
    if (path === "service.type") {
      candidates.push("LoadBalancer", "ClusterIP", "NodePort");
    } else if (path === "image.pullpolicy") {
      candidates.push("IfNotPresent", "Always", "Never");
    }
    candidates.push(...field.enumValues);
  }

  if (field.type === "boolean") {
    if (/(enabled|create|install|expose|publish)/i.test(path)) {
      candidates.push(true, false);
    } else {
      candidates.push(false, true);
    }
  }

  if (field.type === "integer" || field.type === "number") {
    if (/(^|\.)(replicacount|replicas)$/i.test(path)) {
      candidates.push(2, 3, 1);
    } else if (/minreplicas/i.test(path)) {
      candidates.push(2, 3, 1);
    } else if (/maxreplicas/i.test(path)) {
      candidates.push(5, 3, 10);
    }
  }

  if (field.type === "string") {
    if (/ingress\.classname/i.test(path)) {
      candidates.push("nginx", "alb");
    } else if (/(hostname|\.host$)/i.test(path)) {
      candidates.push("example.local");
    } else if (/storageclass/i.test(path)) {
      candidates.push("standard");
    } else if (/persistence\.size/i.test(path)) {
      candidates.push("8Gi");
    }
  }

  if (field.type === "object") {
    if (path === "resources") {
      candidates.push({
        limits: { cpu: "500m", memory: "512Mi" },
        requests: { cpu: "250m", memory: "256Mi" }
      });
    } else if (path === "resources.requests") {
      candidates.push({ cpu: "250m", memory: "256Mi" });
    } else if (path === "resources.limits") {
      candidates.push({ cpu: "500m", memory: "512Mi" });
    } else if (/securitycontext/i.test(path)) {
      candidates.push({
        allowPrivilegeEscalation: false,
        runAsNonRoot: true
      });
    } else if (/nodeselector/i.test(path)) {
      candidates.push({ "kubernetes.io/os": "linux" });
    }
  }

  return dedupeValues(candidates).filter((value) => isCompatibleOverrideValue(field, value));
}

function buildSuggestedValues(
  field: OverrideField,
  input: { schemaExamples?: unknown[] }
): Pick<OverrideField, "exampleValue" | "alternativeValues"> {
  const candidates = buildCandidateSuggestions(field, input.schemaExamples);
  const changedCandidates = candidates.filter((value) => !areEqual(value, field.defaultValue));
  const exampleValue = changedCandidates[0];
  const alternativeValues = dedupeValues(
    candidates.filter((value) => !areEqual(value, exampleValue))
  ).slice(0, 3);

  return {
    exampleValue,
    alternativeValues: alternativeValues.length > 0 ? alternativeValues : undefined
  };
}

function scoreField(
  field: OverrideField,
  input: { hasTitle: boolean; hasFormHint: boolean; schemaExamples: unknown[] }
): number {
  let score = 0;
  const pathDepth = splitPath(field.path).length;
  const path = field.path;
  const description = field.description ?? "";

  if (field.required) score += 14;
  if (field.enumValues && field.enumValues.length > 0) score += 12;
  if (field.enumValues && field.enumValues.length > 0 && field.enumValues.length <= 5) score += 4;
  if (field.description) score += 6;
  if (input.hasTitle) score += 4;
  if (input.hasFormHint) score += 8;
  if (input.schemaExamples.length > 0) score += 7;
  if (field.defaultValue !== undefined) score += 4;

  if (pathDepth <= 2) score += 8;
  else if (pathDepth <= 4) score += 5;
  else if (pathDepth <= 6) score += 2;
  else score -= 4;

  switch (field.type) {
    case "boolean":
    case "integer":
    case "number":
    case "string":
      score += 10;
      break;
    case "array":
      score += ACTIONABLE_PATH_PATTERN.test(path) ? 6 : 3;
      break;
    case "object":
      score += ACTIONABLE_PATH_PATTERN.test(path) ? 5 : 2;
      break;
    default:
      score += 2;
  }

  for (const weight of KEYWORD_WEIGHTS) {
    if (weight.pattern.test(path)) score += weight.weight;
    if (description && weight.pattern.test(description)) score += Math.ceil(weight.weight / 4);
  }

  for (const exact of EXACT_PATH_WEIGHTS) {
    if (exact.pattern.test(path)) score += exact.weight;
  }

  if (ACTIONABLE_PATH_PATTERN.test(path)) score += 8;
  if (NOISE_PATH_PATTERN.test(path)) score -= 18;
  if (NOISE_DESCRIPTION_PATTERN.test(description)) score -= 12;
  if (field.type === "object" && /(annotations|labels)$/i.test(path)) score -= 8;

  return Math.max(score, 0);
}

function shouldIncludeParentObjectField(path: string): boolean {
  return OPERATIONAL_OBJECT_PATTERN.test(path);
}

function createField(input: {
  path: string;
  type: OverrideFieldType;
  required: boolean;
  title?: string;
  description?: string;
  enumValues?: string[];
  defaultValue?: unknown;
  schemaExamples?: unknown[];
  hasFormHint?: boolean;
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

  field.score = scoreField(field, {
    hasTitle: Boolean(input.title?.trim()),
    hasFormHint: Boolean(input.hasFormHint),
    schemaExamples: input.schemaExamples ?? []
  });

  return {
    ...field,
    ...buildSuggestedValues(field, {
      schemaExamples: input.schemaExamples
    })
  };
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
      if (shouldIncludeParentObjectField(path)) {
        fields.push(
          createField({
            path,
            type,
            required,
            title: propertySchema.title,
            description: propertySchema.description,
            defaultValue:
              propertySchema.default !== undefined ? propertySchema.default : valueDefault,
            schemaExamples: propertySchema.examples,
            hasFormHint: propertySchema.form
          })
        );
      }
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
          propertySchema.default !== undefined ? propertySchema.default : valueDefault,
        schemaExamples: propertySchema.examples,
        hasFormHint: propertySchema.form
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
        description: "Derived from values.yaml",
        defaultValue: value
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
