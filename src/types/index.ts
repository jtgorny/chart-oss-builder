export type OverrideFieldType =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "array"
  | "object";

export type FieldCategory =
  | "network"
  | "security"
  | "scaling"
  | "resources"
  | "storage"
  | "image"
  | "scheduling"
  | "other";

export type AIStatus = "enabled" | "fallback";

export type OverrideField = {
  path: string;
  label: string;
  description?: string;
  type: OverrideFieldType;
  required: boolean;
  enumValues?: string[];
  defaultValue?: unknown;
  exampleValue?: unknown;
  alternativeValues?: unknown[];
  score: number;
  category: FieldCategory;
  aiHint?: string;
};

export type ChartSummary = {
  packageId: string;
  name: string;
  description: string;
  version: string;
  appVersion?: string;
  stars: number;
  hasValuesSchema: boolean;
  repository: {
    name: string;
    displayName?: string;
    url: string;
    verifiedPublisher: boolean;
    official: boolean;
    organizationName?: string;
  };
};

export type ChartSearchResponse = {
  total: number;
  items: ChartSummary[];
};

export type ChartDetailsResponse = {
  packageId: string;
  name: string;
  description: string;
  readme?: string;
  homeUrl?: string;
  links?: Array<{
    name: string;
    url: string;
  }>;
  latestVersion: string;
  appVersion?: string;
  availableVersions: string[];
  repository: {
    name: string;
    displayName?: string;
    url: string;
    verifiedPublisher: boolean;
    official: boolean;
    organizationName?: string;
  };
};

export type ChartConfigResponse = {
  packageId: string;
  version: string;
  valuesYaml: string;
  valuesSchema?: Record<string, unknown>;
  recommendedFields: OverrideField[];
  allFields: OverrideField[];
  aiStatus: AIStatus;
  aiNotice?: string;
  valuesNotice?: string;
};

export type GenerateValuesRequest = {
  baseValuesYaml: string;
  overrides: Record<string, unknown>;
};

export type GenerateValuesResponse = {
  overridesYaml: string;
  mergedYaml: string;
  changedPaths: string[];
  lint: {
    overrides: {
      ok: boolean;
      message: string;
    };
    merged: {
      ok: boolean;
      message: string;
    };
  };
};
