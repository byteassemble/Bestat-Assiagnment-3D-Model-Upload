# 3D モデルアップロードプラットフォーム

GLB モデルをアップロードし、STL に変換、サムネイルを生成して、ジョブの進行状況をリアルタイムに表示します。

> English version: [README.md](README.md)

## アーキテクチャ

```
Next.js UI  ◀──REST + Socket.IO──▶  NestJS API ──Prisma──▶ Postgres
                                         │
                                    BullMQ │ Redis (キュー + Pub/Sub)
                                         ▼
                                    Worker (three.js / Puppeteer)
```

- `apps/api` — NestJS REST + Socket.IO (`/jobs` ネームスペース)。
- `apps/worker` — `stl-convert` と `thumbnail` ジョブを処理する BullMQ コンシューマー。
- `apps/web` — Next.js App Router クライアント (React Query + Socket.IO)。
- `packages/shared` — 共有 DTO と定数。
- `prisma/schema.prisma` — 共通の Prisma スキーマ。

ファイルは `./storage/` 配下に保存され、`/files/*` で配信されます。

## 技術スタック

- **TypeScript 5** (node16 モジュール)、**Node 20+**、**pnpm 9** ワークスペース。
- **API**: NestJS 10、Socket.IO、BullMQ、ioredis、Prisma 5、Multer。
- **Worker**: BullMQ、ioredis、Prisma 5、three.js + 自作 GLB パーサー、バイナリ STL ライター。サムネイルは CPU ラスタライザー (デフォルト、`pngjs`) または `puppeteer-core` + three.js `WebGLRenderer` (`THUMBNAIL_RENDERER=puppeteer`)。
- **Web**: Next.js 16 / React 19、TanStack Query v5、Tailwind v4、shadcn/ui (Radix)、`lucide-react`、`next-themes`。
- **データ**: PostgreSQL (ローカル または Neon)、Redis (ローカル または Upstash / Redis Cloud)。
- **テスト**: Jest + Supertest (api)、Jest (worker)、Vitest + Testing Library (web)。

## 前提条件

Node 20+、pnpm 9+、PostgreSQL (ローカル または Neon)、Redis (ローカル または Upstash)。Docker は不要。

## セットアップ

```bash
pnpm install
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
pnpm prisma:migrate
```

### クラウドデータベース

**Neon** — プール接続 URL を `DATABASE_URL` に、ダイレクト URL を `DIRECT_URL` に貼り付け (両方とも `?sslmode=require` 付き)。

**Upstash / Redis Cloud** — `rediss://` 形式の URL を `REDIS_URL` に貼り付け。(`REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_TLS=true` のホスト・ポート分割形式も可)

## 起動

```bash
pnpm dev          # api + worker + web を並列起動
# または個別に:
pnpm dev:api      # http://localhost:4000
pnpm dev:worker
pnpm dev:web      # http://localhost:3000
```

<http://localhost:3000> を開き、`.glb` ファイルをアップロード ([サンプルモデル](https://github.com/KhronosGroup/glTF-Sample-Models/tree/main/2.0))、2 つのジョブがリアルタイムに進行する様子を確認できます。各ジョブには **Rerun** (再実行) ボタンがあります。

## API

| Method | Path | 説明 |
|--------|------|------|
| GET    | `/api/models` | モデル一覧 (ジョブ状態付き)。 |
| GET    | `/api/models/:id` | メタデータ + ジョブ詳細。 |
| POST   | `/api/models` | マルチパートアップロード (`file`、GLB のみ)。 |
| POST   | `/api/models/:id/jobs/:type/rerun` | `stl-convert` または `thumbnail` を再キュー。 |
| GET    | `/files/*` | 静的ファイル配信。 |
| WS     | `/jobs` (Socket.IO) | `job.updated` を発火。クライアントは `emit('subscribe', { modelId })`。 |

## テスト

前提: `pnpm install` 済みであること。API と worker のテストでは Postgres `DATABASE_URL` に到達可能である必要があります (Prisma はインメモリスタブを使うが、ts-jest がクライアントをロードするため)。Redis は **不要** — BullMQ プロデューサーはスタブされています。

```bash
# 全スイート (api + worker + web)
pnpm test

# 個別スイート
pnpm --filter @app/api test       # Jest + Supertest → 6 件
pnpm --filter @app/worker test    # Jest             → 1 件
pnpm --filter @app/web test       # Vitest + RTL     → 5 件

# watch / カバレッジ
pnpm --filter @app/api test -- --watch
pnpm --filter @app/web test -- --coverage
```

各スイートの内容:

- **API** (`apps/api/test/models.spec.ts`): `GET /api/models` 空一覧、`POST /api/models` 正常系 (GLB アップロード → モデル + 2 ジョブ作成)、非 GLB の拒否、`GET /api/models/:id` 200 / 404、再実行の再キュー。Prisma と BullMQ をインメモリスタブで使用。
- **Worker** (`apps/worker/test/stl.spec.ts`): メモリ上で 1 三角形の GLB を構築 → 自作パーサーで読み込み → バイナリ STL 出力 → ヘッダーと三角形数 (134 バイト、count=1) を検証。
- **Web** (`apps/web/tests/*`): `ModelList` はモデルとステータスバッジを描画、`UploadDialog` は `.glb` を受け付け他拡張子を拒否。

## 実装メモ

- **GLB → STL**: 自作パーサー (`apps/worker/src/three/loadGlb.ts`) が glTF JSON を走査し、プリミティブごとに `BufferGeometry` を構築 — `GLTFLoader` のブラウザ依存を回避。STL はバイナリ形式で出力。
- **サムネイル**: デフォルトの CPU ラスタライザー (Z バッファ、重心座標カラー、2 灯シェーディング、sRGB ガンマ) で外部依存を抑えています。`THUMBNAIL_RENDERER=puppeteer` を設定すると IBL + ACES トーンマッピングを使ったヘッドレス Chrome レンダラーに切り替わります。
- **リアルタイム**: worker はジョブ状態遷移を Redis チャンネル `job-events` に publish、`JobsGateway` がそれを Socket.IO に転送。クライアントは各イベントで React Query のキャッシュを無効化。
- **ストレージ構成**:
  ```
  storage/
  ├── models/       <uuid>.glb
  ├── stl/          <modelId>.stl
  └── thumbnails/   <modelId>.png
  ```

## AI ツールの利用

**Claude** のエージェントモードで足場作り (モノレポ構成、GLB パーサー、STL ライター、サムネイルレンダラー) を実施。全出力を手動でレビュー・調整しました。

## 制約事項

- 認証なし、オブジェクトストレージなし (ローカル FS のみ)。
- 自作 GLB パーサーは indexed / non-indexed の三角形メッシュ (`POSITION` / `NORMAL` + 任意の `COLOR_0`) のみサポート。テクスチャ、アニメーション、スキニングは無視。
- BullMQ は `attempts: 1`。再実行は UI からユーザー操作で行います。

## 作業時間

| タスク | 時間 |
|------|------|
| 設計 + モノレポ + Prisma スキーマ | 0.5 h |
| API (コントローラー、サービス、キュー、ゲートウェイ) | 0.75 h |
| Worker (GLB パーサー、STL ライター、CPU サムネイル) | 1.0 h |
| Puppeteer サムネイルレンダラー (three.js + IBL + ACES) | 0.5 h |
| Web アプリ (Next.js + React Query + Socket.IO) | 1.0 h |
| テスト (api + worker + web) | 0.5 h |
| クラウド DB 接続 (Neon + Upstash) | 0.25 h |
| README + 手動検証 | 0.5 h |
| **合計** | **約 5 h** |
