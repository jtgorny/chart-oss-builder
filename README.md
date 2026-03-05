# Chart Override Builder

Artifact Hub style Helm chart explorer that helps users select high-impact overrides and generate:

- `overrides-values.yaml` (changed keys only)
- `merged-values.yaml` (full merged values)

## Features

- Search public Helm charts via Artifact Hub
- Load chart details, versions, values, and optional values schema
- Deterministic override recommendations with AI hints enabled by default
- Automatic fallback to deterministic-only mode if AI is unavailable
- Smart field-based editing plus raw YAML override editor
- Server-side values generation endpoint with changed-path reporting
- Container and Helm chart deployment assets

## Tech Stack

- Next.js App Router (TypeScript)
- Server route handlers for Artifact Hub proxying and YAML generation
- OpenAI API integration for hint ranking
- Vitest unit tests for recommendation and YAML engines

## Environment Variables

- `OPENAI_API_KEY` (optional, but required for AI hints)
- `OPENAI_MODEL` (optional, default: `gpt-4.1-mini`)

If `OPENAI_API_KEY` is missing or unavailable, the app silently falls back to deterministic recommendations.

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## API Endpoints

- `GET /api/charts/search`
- `GET /api/charts/:repoName/:packageName`
- `GET /api/charts/:packageId/:version/config`
- `POST /api/generate-values`
- `GET /api/health`

Legacy compatibility route is still available at `GET /api/charts/details/:repoName/:packageName`.

## Tests

```bash
npm test
```

## Build and Run

```bash
npm run build
npm run start
```

## Container

```bash
docker build -t chart-override-builder:local .
docker run --rm -p 3000:3000 -e OPENAI_API_KEY="$OPENAI_API_KEY" chart-override-builder:local
```

## Helm Deploy

```bash
helm upgrade --install chart-override-builder ./helm/helm-override-builder \
  --set image.repository=<your-image-repo> \
  --set image.tag=<your-image-tag> \
  --set env.OPENAI_API_KEY=<your-openai-key>
```
