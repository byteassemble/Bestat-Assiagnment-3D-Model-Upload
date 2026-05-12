# 3D Model Upload Platform

Upload GLB models, convert to STL, render thumbnails, and watch job status update live.

> 日本語版は [README.ja.md](README.ja.md) を参照してください。

## Architecture

```
Next.js UI  ◀──REST + Socket.IO──▶  NestJS API ──Prisma──▶ Postgres
                                         │
                                    BullMQ │ Redis (queues + pub/sub)
                                         ▼
                                    Worker (three.js / Puppeteer)
```

- `apps/api` — NestJS REST + Socket.IO (`/jobs` namespace).
- `apps/worker` — BullMQ consumer running `stl-convert` and `thumbnail` jobs.
- `apps/web` — Next.js App Router client (React Query + Socket.IO).
- `packages/shared` — DTOs and constants.
- `prisma/schema.prisma` — Shared Prisma schema.

Files live under `./storage/` and are served at `/files/*`.

## Tech Stack

- **TypeScript 5** (node16 modules), **Node 20+**, **pnpm 9** workspaces.
- **API**: NestJS 10, Socket.IO, BullMQ, ioredis, Prisma 5, Multer.
- **Worker**: BullMQ, ioredis, Prisma 5, three.js + custom GLB parser, binary STL writer. Thumbnails via CPU rasterizer (default, `pngjs`) or `puppeteer-core` + three.js `WebGLRenderer` (`THUMBNAIL_RENDERER=puppeteer`).
- **Web**: Next.js 16 / React 19, TanStack Query v5, Tailwind v4, shadcn/ui (Radix), `lucide-react`, `next-themes`.
- **Data**: PostgreSQL (local or Neon), Redis (local or Upstash / Redis Cloud).
- **Tests**: Jest + Supertest (api), Jest (worker), Vitest + Testing Library (web).

## Prerequisites

Node 20+, pnpm 9+, PostgreSQL (local or Neon), Redis (local or Upstash). No Docker required.

## Setup

```bash
pnpm install
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
pnpm prisma:migrate
```

### Cloud databases

**Neon** — paste pooled URL into `DATABASE_URL` and direct URL into `DIRECT_URL` (both with `?sslmode=require`).

**Upstash / Redis Cloud** — paste the `rediss://` URL into `REDIS_URL`. (Discrete host/port form via `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`/`REDIS_TLS=true` also works.)

## Run

```bash
pnpm dev          # api + worker + web in parallel
# or individually:
pnpm dev:api      # http://localhost:4000
pnpm dev:worker
pnpm dev:web      # http://localhost:3000
```

Open <http://localhost:3000>, upload a `.glb` ([sample models](https://github.com/KhronosGroup/glTF-Sample-Models/tree/main/2.0)), and watch the two jobs progress live. Each job has a **Rerun** button.

## API

| Method | Path | Description |
|--------|------|-------------|
| GET    | `/api/models` | List models with per-job status. |
| GET    | `/api/models/:id` | Full metadata + jobs. |
| POST   | `/api/models` | Multipart upload (`file`, GLB only). |
| POST   | `/api/models/:id/jobs/:type/rerun` | Re-queue `stl-convert` or `thumbnail`. |
| GET    | `/files/*` | Static file download. |
| WS     | `/jobs` (Socket.IO) | Emits `job.updated`; clients `emit('subscribe', { modelId })`. |

## Tests

Prerequisites: `pnpm install` has been run. API and worker tests need a Postgres `DATABASE_URL` reachable (they hit Prisma via in-memory stubs but ts-jest still loads the client); Redis is **not** required — the BullMQ producer is stubbed.

```bash
# all suites (api + worker + web)
pnpm test

# individual suites
pnpm --filter @app/api test       # Jest + Supertest → 6 tests
pnpm --filter @app/worker test    # Jest             → 1 test
pnpm --filter @app/web test       # Vitest + RTL     → 5 tests

# watch / coverage
pnpm --filter @app/api test -- --watch
pnpm --filter @app/web test -- --coverage
```

What each suite covers:

- **API** (`apps/api/test/models.spec.ts`): `GET /api/models` empty list, `POST /api/models` happy path (GLB upload → model + 2 queued jobs), non-GLB rejection, `GET /api/models/:id` 200 + 404, rerun re-enqueues. Uses in-memory Prisma + BullMQ stubs.
- **Worker** (`apps/worker/test/stl.spec.ts`): builds a 1-triangle GLB in memory, runs the custom parser, exports binary STL, asserts header + triangle count (134 bytes, count=1).
- **Web** (`apps/web/tests/*`): `ModelList` renders models + status badges; `UploadDialog` accepts `.glb` and rejects other extensions.

## Implementation notes

- **GLB → STL**: hand-rolled parser (`apps/worker/src/three/loadGlb.ts`) walks glTF JSON and builds `BufferGeometry` per primitive — avoids `GLTFLoader`'s browser globals. STL is written as binary.
- **Thumbnails**: default CPU rasterizer (z-buffer, barycentric color, two-light shading, sRGB gamma) keeps the worker dependency-free. Setting `THUMBNAIL_RENDERER=puppeteer` switches to a headless Chrome renderer with IBL + ACES tone mapping.
- **Realtime**: worker publishes job transitions to Redis channel `job-events`; `JobsGateway` forwards them to Socket.IO. Clients invalidate their React Query cache on each event.
- **Storage**:
  ```
  storage/
  ├── models/       <uuid>.glb
  ├── stl/          <modelId>.stl
  └── thumbnails/   <modelId>.png
  ```

## AI tool usage

Scaffolded with **Claude** in agent mode (monorepo layout, GLB parser, STL writer, thumbnail renderers). All output was reviewed and adjusted by hand.

## Limitations

- No auth, no object storage (local FS only).
- Custom GLB parser supports indexed/non-indexed triangles with `POSITION`/`NORMAL` (+ optional `COLOR_0`); ignores textures, animations, skinning.
- BullMQ `attempts: 1`; reruns are user-initiated via the UI.

## Time Spent

| Task | Time |
|------|------|
| Architecture + monorepo + Prisma schema | 0.5 h |
| API (controllers, services, queue, gateway) | 0.75 h |
| Worker (GLB parser, STL writer, CPU thumbnail rasterizer) | 1.0 h |
| Puppeteer thumbnail renderer (three.js + IBL + ACES) | 0.5 h |
| Web app (Next.js + React Query + Socket.IO) |1.0 h |
| Tests (api + worker + web) | 0.5 h |
| Cloud-DB wiring (Neon + Upstash) | 0.25 h |
| README + manual verification | 0.5 h |
| **Total** | **~5 h** |
