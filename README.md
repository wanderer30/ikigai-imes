# Digital Paperwork — Monorepo

Local/offline manufacturing paperwork app, plus a **Vercel demo** that stores all business data in **session cookies** (nothing retained after the browser session ends).

## Apps

| Package | Path | Persistence | Deploy |
|---------|------|-------------|--------|
| `@mes/local` | [`apps/local`](apps/local) | Prisma → MySQL (dev) or SQLite (`.exe`) | Offline client package |
| `@mes/demo` | [`apps/demo`](apps/demo) | Session cookies via `@mes/store` | **Vercel** |

## Packages

| Package | Purpose |
|---------|---------|
| `@mes/shared` | Shared enums, dynamic-form helpers, date utils, `safeCallbackUrl` |
| `@mes/store` | `DataStore` contract — `PrismaStore` + `CookieStore` |
| `@mes/ui` | Orphaned package folder (not wired into apps; do not depend on it without a deliberate revive) |

## Prerequisites

- **Node.js 20+**
- **pnpm 9+** (`npm i -g pnpm`)
- **Docker Desktop** (recommended for local MySQL) — or any MySQL reachable via `DATABASE_URL`

## Setup (local product)

```bash
pnpm install
cp apps/local/.env.example apps/local/.env.local
# First time: start MySQL, migrate, seed
pnpm setup:local
# Day-to-day: start MySQL (if needed) + Next.js
pnpm dev:docker
```

Open [http://localhost:3000](http://localhost:3000)

`pnpm setup:local` runs `docker compose up -d --wait`, then Prisma migrate + seed.  
`pnpm dev:docker` only brings the DB up (waits until healthy) and starts the app.

**Windows demo (one click):** double-click [`apps/local/tools/demo-launcher/MES Demo Launcher.bat`](apps/local/tools/demo-launcher/MES%20Demo%20Launcher.bat) — starts Docker/MySQL/MES if needed; close the launcher window (or press Enter) to stop only what it started. See [`apps/local/tools/demo-launcher/README.md`](apps/local/tools/demo-launcher/README.md).

## Setup (demo)

```bash
pnpm install
# apps/demo/.env.local
# AUTH_SECRET="your-random-secret-at-least-32-characters"
pnpm dev:demo
```

Open [http://localhost:3001](http://localhost:3001)

Demo data lives in **session cookies** only. Closing the browser (or clicking **Reset demo**) clears it. No database required.

### Demo accounts

| Username | Password  | Role          |
|----------|-----------|---------------|
| admin    | admin123  | Admin         |
| user     | user123   | Standard User |

## Deploy demo to Vercel

1. Import this GitHub repo in Vercel.
2. Set **Root Directory** to `apps/demo` (or leave repo root and rely on [`apps/demo/vercel.json`](apps/demo/vercel.json) + install from root).
3. Install command: `pnpm install` (from monorepo root — enable pnpm in Vercel).
4. Build command: `pnpm --filter @mes/demo build`
5. Environment variables:
   - `AUTH_SECRET` — required (32+ random characters)
   - `AUTH_URL` — optional, set to your production URL (e.g. `https://your-app.vercel.app`)
6. **Do not** set `DATABASE_URL` for the demo.

Recommended Vercel project settings when Root Directory = `apps/demo`:

- Framework: Next.js
- Include files outside root for monorepo (default for pnpm workspaces)

## Scripts (repo root)

| Command | Description |
|---------|-------------|
| `pnpm setup:local` | Docker MySQL up + migrate + seed (first-time) |
| `pnpm dev:docker` | Docker MySQL up (wait healthy) + app on :3000 |
| `pnpm db:up` / `db:down` / `db:logs` | Manage the MySQL container only |
| `pnpm dev:local` | App only (assumes DB already running) |
| `pnpm dev:demo` | Cookie demo on :3001 |
| `pnpm build:local` | Build local / standalone |
| `pnpm build:demo` | Build Vercel demo |
| `pnpm db:setup` | Migrate + seed (DB must already be up) |
| `pnpm exe:build` | Package offline Windows client |

## Architecture

```text
apps/local  → PrismaStore → MySQL / SQLite file
apps/demo   → CookieStore → session cookies (lz-string chunked)
                 ↑
           packages/store DataStore
```

## Default accounts (local seed)

Same as demo: `admin` / `admin123`, `user` / `user123`. **Change these immediately** on any network-reachable install.

## Docs

- [`apps/local/DEVELOPER.md`](apps/local/DEVELOPER.md) — coding standards, structure, troubleshooting, how to add features
- [`apps/local/LOGGING.md`](apps/local/LOGGING.md) — operational logging, log locations, client PC retrieval
- [`apps/local/FINAL_REPORT.md`](apps/local/FINAL_REPORT.md) — Phase 1–6 hardening handoff summary
- [`apps/local/tools/README.md`](apps/local/tools/README.md) — Windows client packaging & licensing

## Operational logs (`@mes/local`)

On a client PC, logs live in `<install>/logs/` (`app.log`, `error.log`, `launcher.log`). In development they go to `apps/local/logs/`. Full guide: [`apps/local/LOGGING.md`](apps/local/LOGGING.md).
