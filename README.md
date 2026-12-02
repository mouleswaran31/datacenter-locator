# GridAtlas — Data Centre Site Selection & Intelligence Platform

A full-stack geospatial due-diligence platform that consolidates scattered **Environmental**, **Legal**, **Geographical**, and **Community** information into a deterministic Multi-Criteria Decision Analysis (MCDA) scoring and comparison workspace.

## Features

- **Unified 4-Pillar Data Model & Citations**: Normalizes environmental resilience, regulatory zoning/permitting, grid/fiber geography, and community alignment with source attribution and verification timestamps.
- **Deterministic MCDA Engine (`packages/shared`)**:
  - **Hard-Stop Compliance Gates**: Automatically disqualifies sites overlapping protected habitats, 100-year floodplains, prohibited zoning, insufficient MW capacity, or evaporative cooling on water-capped sites.
  - **Live Weight Tuning & Presets**: Switch between `Balanced Enterprise`, `Hyperscale AI / HPC`, `Low-Latency Metro Edge`, and `Zero-Water Sustainable` presets or customize pillar weights.
- **Interactive Geospatial Explorer (`apps/web`)**: Leaflet map with tier-colored site pins, toggleable GeoJSON overlay layers (Power Grid, Fiber Trunks, Flood Zones, Protected Areas, Community Risk), accessible detail tabs, 2–4 site comparison matrix, sanitized Markdown/JSON export, custom location evaluator, and source ingestion registry.
- **REST API & Persistence (`apps/api`)**: Express 5 + Zod validation + Helmet/CORS/rate-limiting + `node:sqlite` repository layer.

## Monorepo Structure

```text
datacenter-locator/
├── api/                 # Vercel Serverless Express entrypoint
├── apps/
│   ├── api/             # Express REST API, SQLite repositories, and curated seed data
│   └── web/             # React 19 + Vite + Tailwind CSS + Leaflet frontend
├── packages/
│   └── shared/          # Shared Zod schemas, presets, and deterministic MCDA engine
├── vercel.json          # Vercel build, output, security headers, and rewrite rules
└── package.json         # npm workspaces root
```

## Local Development

Requires **Node.js 24.x**.

```bash
npm install
npm run build
npm run dev
```

- Web UI: `http://localhost:5173`
- API Server: `http://localhost:4000/api/v1/health`

## Verification

```bash
npm run typecheck
npm run lint
npm run test:coverage
npm run build
```

## Deploying to Vercel

This repository is preconfigured with `vercel.json` and `api/index.ts`:
- `buildCommand`: `npm run build`
- `outputDirectory`: `apps/web/dist`
- Node runtime: `24.x` (`node:sqlite` writes to `/tmp/datacenter.db` and auto-seeds on cold start when `VERCEL=1`).
