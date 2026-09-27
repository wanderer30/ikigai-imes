# IKIGAI MES — local demo launcher (Wednesday demo)

One double-click launcher for the **existing local MySQL + Next.js dev** environment (not the standalone client package).

## Operator steps

1. Ensure the project was set up once by your developer (`pnpm install`, `apps/local/.env.local`, `pnpm setup:local`).
2. Double-click **`MES Demo Launcher.bat`**.
3. Wait until the status screen shows **READY** and the browser opens.
4. Use the MES in the browser. The Raspberry Pi discovers **`_ikigai-mes._tcp`** via the normal dev mDNS startup (unchanged).
5. When finished, press **Enter** in the launcher window for a clean shutdown (or close the window). Only processes **this launcher started** are stopped.

## What it runs (existing scripts)

| Step | Command / behavior |
|------|-------------------|
| Docker | Starts Docker Desktop if needed (Program Files or `%LOCALAPPDATA%\Programs\DockerDesktop`); waits until `docker info` works |
| MySQL | `docker compose up -d --wait` in `apps/local` (only if not already running) |
| MES | `pnpm dev:local` from repo root (only if port 3000 is not already serving `/api/devices/identify`) |

## Process ownership (shutdown)

| Resource | Stopped on close? |
|----------|-------------------|
| MES started by this launcher | Yes (`taskkill /T` on the `pnpm dev:local` tree) |
| MySQL started by this launcher | Yes (`docker compose down` in `apps/local`, **no `-v`**) |
| Docker Desktop (already running or started by launcher) | No (left running; safer for other Docker use) |
| MySQL already running | No |
| MES already running before launch | No |

State file (for recovery): `%LOCALAPPDATA%\MES-Digital-Paperwork\demo-launcher-state.json`  
Dev logs: `%LOCALAPPDATA%\MES-Digital-Paperwork\mes-demo-dev.log` (stdout) and `mes-demo-dev.err.log` (stderr)

Only one launcher window at a time (global mutex).

## LAN address

Detected automatically via `detect-lan.mjs` (same rules as the packaged launcher — private IPv4, skip virtual adapters). Not hardcoded.

## Does not change

Pi code, production-count API, mDNS implementation, client package, or database data/volumes.
