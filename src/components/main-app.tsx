"use client";

import { FieldInput } from "@/components/field-input";
import { flattenObjectToPathMap, pathMapToNestedObject } from "@/lib/path-utils";
import { chooseDefaultChartVersion } from "@/lib/version-utils";
import {
  buildChangedSubset,
  deepMerge,
  dumpYaml,
  lintYamlDocument,
  parseYaml
} from "@/lib/yaml-utils";
import type {
  ChartConfigResponse,
  ChartDetailsResponse,
  ChartSearchResponse,
  ChartSummary,
  GenerateValuesResponse,
  OverrideField
} from "@/types";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

type SearchFilters = {
  q: string;
  sort: "relevance" | "stars" | "last_updated";
  verifiedPublisher: boolean;
  official: boolean;
  hasSchema: boolean;
};

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

export function MainApp(): React.JSX.Element {
  const [filters, setFilters] = useState<SearchFilters>({
    q: "nginx",
    sort: "relevance",
    verifiedPublisher: false,
    official: false,
    hasSchema: false
  });

  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResponse, setSearchResponse] = useState<ChartSearchResponse>({
    total: 0,
    items: []
  });

  const [selectedChart, setSelectedChart] = useState<ChartSummary | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [chartDetails, setChartDetails] = useState<ChartDetailsResponse | null>(null);

  const [selectedVersion, setSelectedVersion] = useState<string>("");
  const [configLoading, setConfigLoading] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [chartConfig, setChartConfig] = useState<ChartConfigResponse | null>(null);

  const [fieldSearch, setFieldSearch] = useState("");
  const [fieldMode, setFieldMode] = useState<"recommended" | "all">("recommended");
  const [editorMode, setEditorMode] = useState<"form" | "yaml">("form");

  const [overridesFlat, setOverridesFlat] = useState<Record<string, unknown>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [rawOverridesText, setRawOverridesText] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);

  const [generateLoading, setGenerateLoading] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GenerateValuesResponse | null>(null);
  const [copyState, setCopyState] = useState<"none" | "overrides" | "merged">("none");
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [chartsHeight, setChartsHeight] = useState<number | null>(null);
  const chartsCardRef = useRef<HTMLElement | null>(null);
  const optionsCardRef = useRef<HTMLDivElement | null>(null);

  const categoryDescriptions: Record<string, string> = {
    network: "Networking, service exposure, ports, ingress, and routing behavior.",
    security: "Auth, secrets, TLS, RBAC, policy, and hardening controls.",
    scaling: "Replica counts, autoscaling, and workload scaling behavior.",
    resources: "CPU/memory requests and limits for workload performance.",
    storage: "Persistent storage classes, volume claims, and data retention.",
    image: "Container image repository, tag, and pull-related settings.",
    scheduling: "Node placement, tolerations, affinity, and topology.",
    other: "General chart configuration outside core operational domains."
  };

  const typeDescriptions: Record<string, string> = {
    string: "Text value. Example: hostname, tag, class name.",
    number: "Numeric value that may include decimals.",
    integer: "Whole number value. Example: replicas, ports.",
    boolean: "true or false flag.",
    array: "List of values or objects.",
    object: "Nested key/value configuration block."
  };

  async function searchCharts(): Promise<void> {
    await searchChartsWith(filters);
  }

  async function searchChartsWith(activeFilters: SearchFilters): Promise<void> {
    setSearchLoading(true);
    setSearchError(null);

    try {
      const params = new URLSearchParams({
        q: activeFilters.q,
        limit: "25",
        offset: "0",
        sort: activeFilters.sort
      });
      if (activeFilters.verifiedPublisher) params.set("verifiedPublisher", "true");
      if (activeFilters.official) params.set("official", "true");
      if (activeFilters.hasSchema) params.set("hasSchema", "true");

      const response = await fetch(`/api/charts/search?${params.toString()}`);
      const body = await readJson<ChartSearchResponse>(response);
      setSearchResponse(body);

      const selectedStillPresent = selectedChart
        ? body.items.some((chart) => chart.packageId === selectedChart.packageId)
        : false;

      if (!selectedStillPresent && body.items.length > 0) {
        setSelectedChart(body.items[0]);
      } else if (body.items.length === 0) {
        setSelectedChart(null);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Search failed.";
      setSearchError(message);
    } finally {
      setSearchLoading(false);
    }
  }

  async function loadChartDetails(chart: ChartSummary): Promise<void> {
    setDetailsLoading(true);
    setDetailsError(null);
    setConfigError(null);
    setChartConfig(null);
    setOverridesFlat({});
    setGenerated(null);

    try {
      const response = await fetch(
        `/api/charts/${encodeURIComponent(chart.repository.name)}/${encodeURIComponent(chart.name)}`
      );
      const body = await readJson<ChartDetailsResponse>(response);
      setChartDetails(body);
      setSelectedVersion(
        chooseDefaultChartVersion(body.availableVersions, body.latestVersion)
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load chart details.";
      setDetailsError(message);
    } finally {
      setDetailsLoading(false);
    }
  }

  async function loadChartConfig(chart: ChartSummary, version: string): Promise<void> {
    setConfigLoading(true);
    setConfigError(null);
    setGenerated(null);

    try {
      const params = new URLSearchParams({
        chartName: chart.name,
        repoName: chart.repository.name,
        description: chart.description
      });
      const response = await fetch(
        `/api/charts/${chart.packageId}/${encodeURIComponent(version)}/config?${params.toString()}`
      );
      const body = await readJson<ChartConfigResponse>(response);
      setChartConfig(body);
      if (body.version && body.version !== version) {
        setSelectedVersion(body.version);
      }
      setOverridesFlat({});
      setFieldErrors({});
      setRawError(null);
      setRawOverridesText("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load chart config.";
      setConfigError(message);
    } finally {
      setConfigLoading(false);
    }
  }

  function updateFlatOverride(path: string, value: unknown): void {
    setOverridesFlat((previous) => {
      const next = { ...previous };
      if (value === undefined || value === "") {
        delete next[path];
      } else {
        next[path] = value;
      }
      return next;
    });
  }

  function onFieldValueChange(field: OverrideField, value: unknown): void {
    if (field.type === "array" || field.type === "object") {
      if (typeof value !== "string") {
        updateFlatOverride(field.path, value);
        return;
      }
      if (!value.trim()) {
        setFieldErrors((previous) => {
          const next = { ...previous };
          delete next[field.path];
          return next;
        });
        updateFlatOverride(field.path, undefined);
        return;
      }
      try {
        const parsed = parseYaml(value);
        if (field.type === "array" && !Array.isArray(parsed)) {
          setFieldErrors((previous) => ({
            ...previous,
            [field.path]: "Expected an array value."
          }));
          return;
        }
        if (
          field.type === "object" &&
          (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
        ) {
          setFieldErrors((previous) => ({
            ...previous,
            [field.path]: "Expected an object value."
          }));
          return;
        }
        setFieldErrors((previous) => {
          const next = { ...previous };
          delete next[field.path];
          return next;
        });
        updateFlatOverride(field.path, parsed);
      } catch {
        setFieldErrors((previous) => ({
          ...previous,
          [field.path]: "Invalid YAML/JSON format."
        }));
      }
      return;
    }

    if (field.type === "integer" || field.type === "number") {
      if (value === undefined || value === "") {
        updateFlatOverride(field.path, undefined);
        return;
      }
      if (typeof value === "number" && Number.isFinite(value)) {
        updateFlatOverride(field.path, value);
        return;
      }
      setFieldErrors((previous) => ({
        ...previous,
        [field.path]: "Invalid numeric value."
      }));
      return;
    }

    updateFlatOverride(field.path, value);
  }

  function applyRawOverrides(): void {
    setRawError(null);
    try {
      const parsed = parseYaml(rawOverridesText);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        setRawError("Raw overrides must be a YAML object.");
        return;
      }
      const changedSubset = buildChangedSubset(baseValuesObject, parsed);
      setOverridesFlat(flattenObjectToPathMap(changedSubset));
      setFieldErrors({});
    } catch {
      setRawError("Unable to parse raw overrides YAML.");
    }
  }

  async function generateValues(): Promise<void> {
    if (!chartConfig) return;
    setGenerateLoading(true);
    setGenerateError(null);

    try {
      const response = await fetch("/api/generate-values", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseValuesYaml: chartConfig.valuesYaml,
          overrides: pathMapToNestedObject(overridesFlat)
        })
      });
      const body = await readJson<GenerateValuesResponse>(response);
      setGenerated(body);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to generate values.";
      setGenerateError(message);
    } finally {
      setGenerateLoading(false);
    }
  }

  async function copyYaml(
    kind: "overrides" | "merged",
    content: string
  ): Promise<void> {
    try {
      await navigator.clipboard.writeText(content);
      setCopyState(kind);
      setCopyNotice(
        kind === "overrides"
          ? "Overrides YAML copied to clipboard."
          : "Merged YAML copied to clipboard."
      );
      setTimeout(() => {
        setCopyState("none");
      }, 1800);
    } catch {
      setCopyState("none");
      setCopyNotice("Copy failed. Browser clipboard access may be blocked.");
    }
  }

  function download(name: string, content: string): void {
    const blob = new Blob([content], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    void searchCharts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedChart) return;
    void loadChartDetails(selectedChart);
  }, [selectedChart]);

  useEffect(() => {
    if (!selectedChart || !selectedVersion) return;
    void loadChartConfig(selectedChart, selectedVersion);
  }, [selectedChart, selectedVersion]);

  const nestedOverrides = useMemo(() => pathMapToNestedObject(overridesFlat), [overridesFlat]);
  const baseValuesObject = useMemo(
    () => (chartConfig ? parseYaml(chartConfig.valuesYaml) : {}),
    [chartConfig]
  );
  const liveOverridesObject = useMemo(
    () => buildChangedSubset(baseValuesObject, nestedOverrides),
    [baseValuesObject, nestedOverrides]
  );
  const liveMergedObject = useMemo(
    () => deepMerge(baseValuesObject, liveOverridesObject),
    [baseValuesObject, liveOverridesObject]
  );
  const liveOverridesYaml = useMemo(() => dumpYaml(liveOverridesObject), [liveOverridesObject]);
  const liveMergedYaml = useMemo(() => dumpYaml(liveMergedObject), [liveMergedObject]);
  const overridesLint = useMemo(
    () => lintYamlDocument(liveOverridesYaml, { requireObjectRoot: true }),
    [liveOverridesYaml]
  );
  const mergedLint = useMemo(
    () => lintYamlDocument(liveMergedYaml, { requireObjectRoot: true }),
    [liveMergedYaml]
  );
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const overrideCount = Object.keys(overridesFlat).length;

  useEffect(() => {
    if (editorMode !== "yaml") return;
    setRawOverridesText(liveMergedYaml);
  }, [editorMode, liveMergedYaml]);

  useEffect(() => {
    function syncChartsHeight(): void {
      if (window.innerWidth <= 1120) {
        setChartsHeight(null);
        return;
      }

      const chartsEl = chartsCardRef.current;
      const optionsEl = optionsCardRef.current;
      if (!chartsEl || !optionsEl) return;

      const height = Math.round(
        optionsEl.getBoundingClientRect().bottom - chartsEl.getBoundingClientRect().top
      );
      if (height > 0) {
        setChartsHeight(height);
      }
    }

    syncChartsHeight();

    const resizeObserver = new ResizeObserver(() => {
      syncChartsHeight();
    });

    if (chartsCardRef.current) resizeObserver.observe(chartsCardRef.current);
    if (optionsCardRef.current) resizeObserver.observe(optionsCardRef.current);

    window.addEventListener("resize", syncChartsHeight);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", syncChartsHeight);
    };
  }, [selectedChart, chartConfig, fieldMode, editorMode, fieldSearch, overridesFlat]);

  const shownFields = useMemo(() => {
    if (!chartConfig) return [];
    const list =
      fieldMode === "recommended" ? chartConfig.recommendedFields : chartConfig.allFields;
    const query = fieldSearch.trim().toLowerCase();
    if (!query) return list;
    return list.filter(
      (field) =>
        field.path.toLowerCase().includes(query) ||
        field.label.toLowerCase().includes(query) ||
        (field.description ?? "").toLowerCase().includes(query)
    );
  }, [chartConfig, fieldMode, fieldSearch]);

  const selectedChartLinks = useMemo(() => {
    if (!chartDetails && !selectedChart) return [];
    const linkMap = new Map<string, string>();

    if (chartDetails?.homeUrl) {
      linkMap.set("Home", chartDetails.homeUrl);
    }

    for (const link of chartDetails?.links ?? []) {
      if (!link?.url) continue;
      const normalizedName = link.name?.trim().toLowerCase() ?? "link";
      let label = "Link";
      if (normalizedName.includes("source")) label = "Source";
      else if (normalizedName.includes("github")) label = "GitHub";
      else if (normalizedName.includes("doc")) label = "Docs";
      else if (normalizedName.length > 0) {
        label = normalizedName.charAt(0).toUpperCase() + normalizedName.slice(1);
      }
      if (!Array.from(linkMap.values()).includes(link.url)) {
        linkMap.set(label, link.url);
      }
    }

    const repoUrl = selectedChart?.repository.url || chartDetails?.repository.url;
    if (repoUrl && !Array.from(linkMap.values()).includes(repoUrl)) {
      linkMap.set("Repository", repoUrl);
    }

    return Array.from(linkMap.entries()).map(([label, url]) => ({ label, url }));
  }, [chartDetails, selectedChart]);

  return (
    <main>
      <section className="hero">
        <div className="hero-brand">
          <div className="cob-logo" aria-hidden="true">
            <Image
              src="/site-logo.png"
              alt=""
              width={56}
              height={56}
              className="cob-logo-image"
            />
          </div>
          <div>
            <div className="cob-wordmark">COB</div>
            <h1>Chart Override Builder</h1>
            <p>
              Search public Helm charts, pick high-impact overrides, and generate both
              <strong> overrides-values.yaml</strong> and <strong> merged-values.yaml</strong>.
            </p>
          </div>
        </div>
      </section>

      <section className="card">
        <form
          className="search-form"
          onSubmit={(event) => {
            event.preventDefault();
            void searchCharts();
          }}
        >
          <div className="search-grid">
          <input
            value={filters.q}
            onChange={(event) =>
              setFilters((previous) => ({ ...previous, q: event.target.value }))
            }
            placeholder="Search chart name, e.g. nginx, cert-manager, prometheus"
          />
          <button type="submit" disabled={searchLoading}>
            {searchLoading ? "Searching..." : "Search"}
          </button>
          </div>
        </form>
        <div className="search-filters-grid">
          <div className="filter-toggles">
            <label className="filter-toggle">
              <input
                type="checkbox"
                checked={filters.verifiedPublisher}
                onChange={(event) => {
                  const nextFilters = {
                    ...filters,
                    verifiedPublisher: event.target.checked
                  };
                  setFilters(nextFilters);
                  void searchChartsWith(nextFilters);
                }}
              />
              <span>Only verified publishers</span>
            </label>
            <label className="filter-toggle">
              <input
                type="checkbox"
                checked={filters.official}
                onChange={(event) => {
                  const nextFilters = { ...filters, official: event.target.checked };
                  setFilters(nextFilters);
                  void searchChartsWith(nextFilters);
                }}
              />
              <span>Only official repositories</span>
            </label>
            <label className="filter-toggle">
              <input
                type="checkbox"
                checked={filters.hasSchema}
                onChange={(event) => {
                  const nextFilters = { ...filters, hasSchema: event.target.checked };
                  setFilters(nextFilters);
                  void searchChartsWith(nextFilters);
                }}
              />
              <span>Only charts with values schema</span>
            </label>
          </div>
          <label className="checkbox sort-filter">
            <span>Sort</span>
            <select
              value={filters.sort}
              onChange={(event) => {
                const nextFilters = {
                  ...filters,
                  sort: event.target.value as SearchFilters["sort"]
                };
                setFilters(nextFilters);
                void searchChartsWith(nextFilters);
              }}
            >
              <option value="relevance">Relevance</option>
              <option value="stars">Stars</option>
              <option value="last_updated">Last Updated</option>
            </select>
          </label>
        </div>
        {searchError ? <div className="error">{searchError}</div> : null}
      </section>

      <section className="layout-grid">
        <article
          ref={chartsCardRef}
          className="card card-fill charts-card"
          style={chartsHeight ? { height: `${chartsHeight}px` } : undefined}
        >
          <h2>Charts ({searchResponse.total})</h2>
          <div className="results">
            {searchResponse.items.map((chart) => (
              <button
                key={`${chart.packageId}:${chart.version}`}
                className={`result-item ${
                  selectedChart?.packageId === chart.packageId ? "active" : ""
                }`}
                onClick={() => setSelectedChart(chart)}
                type="button"
              >
                <strong>
                  {chart.repository.displayName || chart.repository.name}/{chart.name}
                </strong>
                <div className="small muted">
                  {chart.description || "No description available."}
                </div>
                <div className="field-meta">
                  <span className="pill">version {chart.version}</span>
                  <span className="pill">stars {chart.stars}</span>
                  {chart.hasValuesSchema ? <span className="pill">schema</span> : null}
                  {chart.repository.verifiedPublisher ? (
                    <span className="pill">verified</span>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        </article>

        <article className="workspace">
          <section className="card selected-card">
            <h2>Selected Chart</h2>
            {detailsLoading ? <div className="status">Loading chart details...</div> : null}
            {detailsError ? <div className="error">{detailsError}</div> : null}
            {selectedChart ? (
              <div>
                <div>
                  <strong>{selectedChart.name}</strong>
                  <span className="muted small">
                    {" "}
                    from {selectedChart.repository.displayName || selectedChart.repository.name}
                  </span>
                </div>
                {chartDetails ? (
                  <div className="filters">
                    <label className="checkbox">
                      <span>Version</span>
                      <select
                        value={selectedVersion}
                        onChange={(event) => setSelectedVersion(event.target.value)}
                      >
                        {chartDetails.availableVersions.map((version) => (
                          <option key={version} value={version}>
                            {version}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="pill pill-centered">latest {chartDetails.latestVersion}</span>
                  </div>
                ) : null}
                {selectedChartLinks.length > 0 ? (
                  <div className="selected-links">
                    {selectedChartLinks.map((link) => (
                      <a
                        key={`${link.label}:${link.url}`}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="muted">Select a chart to begin.</div>
            )}
          </section>

          <section className="workspace-grid">
            <div ref={optionsCardRef} className="card card-fill options-card">
              <h2>Override Options</h2>
              {configLoading ? <div className="status">Loading values/schema...</div> : null}
              {configError ? <div className="error">{configError}</div> : null}
              {chartConfig ? (
                <>
                  {chartConfig.valuesNotice ? (
                    <div className="status small">{chartConfig.valuesNotice}</div>
                  ) : null}
                  {chartConfig.aiStatus === "fallback" ? (
                    <div className="status small">
                      {chartConfig.aiNotice ||
                        "AI hints unavailable, using standard recommendations."}
                    </div>
                  ) : (
                    <div className="status small">AI hints enabled.</div>
                  )}

                  <div className="tabs">
                    <button
                      className={`tab-btn ${fieldMode === "recommended" ? "active" : "secondary"}`}
                      onClick={() => setFieldMode("recommended")}
                    >
                      Recommended
                    </button>
                    <button
                      className={`tab-btn ${fieldMode === "all" ? "active" : "secondary"}`}
                      onClick={() => setFieldMode("all")}
                    >
                      All Fields
                    </button>
                    <button
                      className={`tab-btn ${editorMode === "form" ? "active" : "secondary"}`}
                      onClick={() => setEditorMode("form")}
                    >
                      Form
                    </button>
                    <button
                      className={`tab-btn ${editorMode === "yaml" ? "active" : "secondary"}`}
                      onClick={() => setEditorMode("yaml")}
                    >
                      Raw YAML
                    </button>
                  </div>

                  {editorMode === "form" ? (
                    <>
                      <input
                        className="field-search-input"
                        value={fieldSearch}
                        onChange={(event) => setFieldSearch(event.target.value)}
                        placeholder="Search by key path, label, or description"
                      />
                      <div className="fields-list">
                        {shownFields.map((field) => (
                          <div key={field.path} className="field-card">
                            <div>
                              <strong>{field.label}</strong>
                              <div className="small muted">{field.path}</div>
                            </div>
                            <div className="field-meta">
                              <span
                                className="pill"
                                title={categoryDescriptions[field.category] ?? categoryDescriptions.other}
                              >
                                {field.category}
                              </span>
                              <span
                                className="pill"
                                title={typeDescriptions[field.type] ?? "Configuration field type."}
                              >
                                {field.type}
                              </span>
                              <span
                                className="pill"
                                title="Relevance score from deterministic ranking (higher is more impactful)."
                              >
                                score {field.score}
                              </span>
                            </div>
                            {field.description ? (
                              <div className="small muted">{field.description}</div>
                            ) : null}
                            <FieldInput
                              field={field}
                              value={overridesFlat[field.path]}
                              error={fieldErrors[field.path]}
                              onValueChange={(value) => onFieldValueChange(field, value)}
                            />
                            {field.aiHint ? <div className="hint">AI: {field.aiHint}</div> : null}
                          </div>
                        ))}
                      </div>
                      <div className="form-footer">
                        <div className="small muted">
                          Form changes apply instantly. Active overrides:{" "}
                          <strong>{overrideCount}</strong>
                        </div>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => {
                            setOverridesFlat({});
                            setFieldErrors({});
                            setGenerated(null);
                          }}
                          disabled={overrideCount === 0}
                        >
                          Clear Form Overrides
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="raw-editor-wrap">
                      <textarea
                        className="raw-editor"
                        value={rawOverridesText}
                        onChange={(event) => setRawOverridesText(event.target.value)}
                      />
                      <button onClick={applyRawOverrides}>Apply Raw Overrides</button>
                      {rawError ? <div className="error">{rawError}</div> : null}
                    </div>
                  )}
                </>
              ) : (
                <div className="muted">Select a chart and version to load override options.</div>
              )}
            </div>

            <div className="card card-fill preview-card">
              <h2>Generated Preview</h2>
              <div className="small muted">Overrides (changed keys only)</div>
              <textarea className="preview-output" readOnly value={liveOverridesYaml} />
              <div className="small muted">Merged values</div>
              <textarea className="preview-output" readOnly value={liveMergedYaml} />
              <div
                className={`status small ${
                  overridesLint.ok && mergedLint.ok ? "status-ok" : "status-bad"
                }`}
              >
                Preview lint: overrides{" "}
                <strong>{overridesLint.ok ? "valid" : "invalid"}</strong>, merged{" "}
                <strong>{mergedLint.ok ? "valid" : "invalid"}</strong>.
                {!overridesLint.ok ? ` ${overridesLint.message}` : ""}
                {!mergedLint.ok ? ` ${mergedLint.message}` : ""}
              </div>
              <div className="output-buttons">
                <button
                  className="secondary"
                  onClick={() =>
                    void copyYaml("overrides", generated?.overridesYaml || liveOverridesYaml)
                  }
                >
                  {copyState === "overrides" ? "Copied Overrides YAML" : "Copy Overrides YAML"}
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    void copyYaml("merged", generated?.mergedYaml || liveMergedYaml)
                  }
                >
                  {copyState === "merged" ? "Copied Merged YAML" : "Copy Merged YAML"}
                </button>
              </div>
              {copyNotice ? <div className="status small">{copyNotice}</div> : null}
              <div className="output-buttons">
                <button
                  className="primary-action"
                  onClick={() => void generateValues()}
                  disabled={
                    !chartConfig ||
                    generateLoading ||
                    hasFieldErrors ||
                    Boolean(rawError) ||
                    !overridesLint.ok ||
                    !mergedLint.ok
                  }
                >
                  {generateLoading
                    ? "Generating Downloadable Values..."
                    : "Generate Downloadable Values"}
                </button>
              </div>
              {generateError ? <div className="error">{generateError}</div> : null}
              {generated ? (
                <>
                  <div className="status small">
                    Generated {generated.changedPaths.length} changed value paths.
                  </div>
                  <div
                    className={`status small ${
                      generated.lint.overrides.ok && generated.lint.merged.ok
                        ? "status-ok"
                        : "status-bad"
                    }`}
                  >
                    Generation lint: overrides{" "}
                    <strong>{generated.lint.overrides.ok ? "valid" : "invalid"}</strong>, merged{" "}
                    <strong>{generated.lint.merged.ok ? "valid" : "invalid"}</strong>.
                  </div>
                  <div className="output-buttons">
                    <button
                      className="secondary"
                      onClick={() =>
                        download("overrides-values.yaml", generated.overridesYaml)
                      }
                    >
                      ⬇ Download overrides-values.yaml
                    </button>
                    <button
                      className="secondary"
                      onClick={() => download("merged-values.yaml", generated.mergedYaml)}
                    >
                      ⬇ Download merged-values.yaml
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </section>
        </article>
      </section>

      <footer className="site-footer card">
        <div className="footer-grid">
          <section>
            <h3>Chart Override Builder</h3>
            <p className="small muted">
              Discover public Helm charts, configure overrides, and generate <code>values.yaml</code> output quickly.
            </p>
          </section>
          <section>
            <h3>Project</h3>
            <div className="footer-links">
              <a href="https://artifacthub.io" target="_blank" rel="noopener noreferrer">
                Browse packages on Artifact Hub
              </a>
              <a href="https://helm.sh" target="_blank" rel="noopener noreferrer">
                Helm documentation
              </a>
              <a href="https://kubernetes.io/docs/home/" target="_blank" rel="noopener noreferrer">
                Kubernetes docs
              </a>
            </div>
          </section>
          <section>
            <h3>Legal</h3>
            <div className="footer-links">
              <a
                href="https://www.apache.org/licenses/LICENSE-2.0"
                target="_blank"
                rel="noopener noreferrer"
              >
                Apache License 2.0
              </a>
              <span className="small muted">
                Licensed under the Apache License, Version 2.0.
              </span>
            </div>
          </section>
        </div>
        <div className="footer-bottom small muted">
          Copyright {new Date().getFullYear()} Chart Override Builder (COB).
        </div>
      </footer>
    </main>
  );
}
