import { withCache } from "@/lib/cache";
import type {
  ChartDetailsResponse,
  ChartSearchResponse,
  ChartSummary
} from "@/types";

const BASE_URL = "https://artifacthub.io/api/v1";
const SEARCH_TTL_MS = 5 * 60 * 1000;
const DETAIL_TTL_MS = 5 * 60 * 1000;
const VALUES_TTL_MS = 24 * 60 * 60 * 1000;

type ArtifactHubSearchPackage = {
  package_id: string;
  name: string;
  description: string;
  version: string;
  app_version?: string;
  stars: number;
  has_values_schema: boolean;
  repository: {
    name: string;
    display_name?: string;
    url: string;
    verified_publisher: boolean;
    official: boolean;
    organization_name?: string;
  };
};

type ArtifactHubSearchResponse = {
  packages: ArtifactHubSearchPackage[];
};

type ArtifactHubVersion = {
  version: string;
};

type ArtifactHubDetailsResponse = {
  package_id: string;
  name: string;
  description: string;
  readme?: string;
  home_url?: string;
  links?: Array<{
    name?: string;
    url: string;
  }>;
  version: string;
  app_version?: string;
  available_versions?: ArtifactHubVersion[];
  repository: {
    name: string;
    display_name?: string;
    url: string;
    verified_publisher: boolean;
    official: boolean;
    organization_name?: string;
  };
};

export type SearchChartsInput = {
  q?: string;
  offset: number;
  limit: number;
  sort: "relevance" | "stars" | "last_updated";
  verifiedPublisher?: boolean;
  official?: boolean;
  hasSchema?: boolean;
};

type SearchResultWithTotal = {
  response: ChartSearchResponse;
  total: number;
};

async function artifactHubFetchJson<T>(
  path: string,
  init?: RequestInit
): Promise<{ body: T; headers: Headers }> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.headers ?? {})
    },
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Artifact Hub request failed: ${response.status} ${path}`);
  }

  const body = (await response.json()) as T;
  return { body, headers: response.headers };
}

async function artifactHubFetchText(path: string): Promise<string> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      accept: "application/yaml"
    },
    cache: "no-store"
  });
  if (!response.ok) {
    throw new Error(`Artifact Hub request failed: ${response.status} ${path}`);
  }
  return response.text();
}

function mapSearchItem(item: ArtifactHubSearchPackage): ChartSummary {
  return {
    packageId: item.package_id,
    name: item.name,
    description: item.description,
    version: item.version,
    appVersion: item.app_version,
    stars: item.stars,
    hasValuesSchema: item.has_values_schema,
    repository: {
      name: item.repository.name,
      displayName: item.repository.display_name,
      url: item.repository.url,
      verifiedPublisher: item.repository.verified_publisher,
      official: item.repository.official,
      organizationName: item.repository.organization_name
    }
  };
}

export async function searchHelmCharts(
  input: SearchChartsInput
): Promise<SearchResultWithTotal> {
  const query = new URLSearchParams();
  query.set("kind", "0");
  query.set("offset", String(input.offset));
  query.set("limit", String(input.limit));
  query.set("sort", input.sort);
  if (input.q) query.set("ts_query_web", input.q);
  if (typeof input.verifiedPublisher === "boolean") {
    query.set("verified_publisher", String(input.verifiedPublisher));
  }
  if (typeof input.official === "boolean") {
    query.set("official", String(input.official));
  }

  const cacheKey = `search:${query.toString()}`;
  return withCache(cacheKey, SEARCH_TTL_MS, async () => {
    const { body, headers } = await artifactHubFetchJson<ArtifactHubSearchResponse>(
      `/packages/search?${query.toString()}`
    );
    const total = Number(headers.get("pagination-total-count") ?? body.packages.length);
    let items = body.packages.map(mapSearchItem);
    if (typeof input.hasSchema === "boolean") {
      items = items.filter((item) => item.hasValuesSchema === input.hasSchema);
    }

    return {
      response: { total, items },
      total
    };
  });
}

export async function getHelmChartDetails(
  repoName: string,
  packageName: string
): Promise<ChartDetailsResponse> {
  return withCache(`detail:${repoName}:${packageName}`, DETAIL_TTL_MS, async () => {
    const { body } = await artifactHubFetchJson<ArtifactHubDetailsResponse>(
      `/packages/helm/${encodeURIComponent(repoName)}/${encodeURIComponent(packageName)}`
    );
    const versions =
      body.available_versions?.map((version) => version.version).filter(Boolean) ?? [];

    return {
      packageId: body.package_id,
      name: body.name,
      description: body.description,
      readme: body.readme,
      homeUrl: body.home_url,
      links: body.links
        ?.filter((link) => Boolean(link.url))
        .map((link) => ({
          name: link.name?.trim() || "link",
          url: link.url
        })),
      latestVersion: body.version,
      appVersion: body.app_version,
      availableVersions: versions.length > 0 ? versions : [body.version],
      repository: {
        name: body.repository.name,
        displayName: body.repository.display_name,
        url: body.repository.url,
        verifiedPublisher: body.repository.verified_publisher,
        official: body.repository.official,
        organizationName: body.repository.organization_name
      }
    };
  });
}

export async function getChartValuesAndSchema(
  packageId: string,
  version: string
): Promise<{ valuesYaml: string; valuesSchema?: Record<string, unknown> }> {
  const cacheKey = `values:${packageId}:${version}`;
  return withCache(cacheKey, VALUES_TTL_MS, async () => {
    const valuesPromise = artifactHubFetchText(
      `/packages/${encodeURIComponent(packageId)}/${encodeURIComponent(version)}/values`
    );
    const schemaPromise = artifactHubFetchJson<Record<string, unknown>>(
      `/packages/${encodeURIComponent(packageId)}/${encodeURIComponent(
        version
      )}/values-schema`
    );

    const [valuesResult, schemaResult] = await Promise.allSettled([
      valuesPromise,
      schemaPromise
    ]);

    if (valuesResult.status === "rejected") {
      throw valuesResult.reason;
    }

    const output: { valuesYaml: string; valuesSchema?: Record<string, unknown> } = {
      valuesYaml: valuesResult.value
    };

    if (schemaResult.status === "fulfilled") {
      output.valuesSchema = schemaResult.value.body;
    }

    return output;
  });
}
