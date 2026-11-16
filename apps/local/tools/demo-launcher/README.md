# IKIGAI MES — local demo launcher (Wednesday demo)

One double-click launcher for the **existing local MySQL + Next.js dev** environment (not the standalone client package).

## Operator steps

1. Ensure the project was set up once by your developer (`pnpm install`, `apps/local/.env.local`, `pnpm setup:local`).
2. Double-click **`MES Demo Launcher.bat`**.
3. Wait until the status screen shows **READY** and the browser opens.
4. Use the MES in the browser. The Raspberry Pi discovers **`_ikigai-mes._tcp`** via the normal dev mDNS startup (unchanged).
5. When finished, press **Enter** in the launcher window for a clean shutdown (or close the window). The launcher stops the MES server it started, stops the MES database containers, then closes Docker Desktop (see below).

## What it runs (existing scripts)

| Step | Command / behavior |
|------|-------------------|
| Docker | Starts Docker Desktop if needed (Program Files or `%LOCALAPPDATA%\Programs\DockerDesktop`); waits until `docker info` works |
| MySQL | `docker compose up -d --wait` in `apps/local` (only if not already running) |
| MES | `pnpm dev:local` from repo root (only if port 3000 is not already serving `/api/devices/identify`) |

## Shutdown

Shutdown runs in this order (`mes-demo-shutdown.ps1`):

1. MES server started by this launcher: `taskkill /T` on that `pnpm dev:local` tree only (PID and start time are checked first).
2. MES database: `docker compose down --timeout 30` in `apps/local` (the MES compose project only, **never `-v`**; the data volume is kept). The launcher waits until the containers have stopped.
3. Docker Desktop: `docker desktop stop`, only once the MES containers have stopped.

| Resource | Stopped on exit? |
|----------|------------------|
| MES started by this launcher | Yes |
| MES already running before launch | No |
| MySQL started by this launcher | Yes |
| MySQL already running | Yes when Docker Desktop is being closed; otherwise no |
| Docker Desktop started by this launcher | Yes |
| Docker Desktop already running | Yes, but only when no containers outside the MES project are running |

If Docker Desktop was already running and other containers are running (or they cannot be checked), Docker Desktop and those containers are left alone. The reason is shown in the window and written to the log. Closing a Docker Desktop that was already running also ends work `docker ps` cannot see (Kubernetes, extensions, in-progress builds).

The launcher never uses `docker kill`/`docker stop` on all containers, never deletes volumes and never kills Docker processes. If `docker desktop stop` is unavailable or fails, it asks you to quit Docker Desktop from the system tray.

**Enter / Ctrl+C / startup error:** shutdown runs in the launcher window. If something needed attention (for example Docker Desktop was left running), the window waits for Enter so you can read why.

**Closing the window:** Windows ends the launcher within seconds, so it starts a hidden helper (`mes-demo-shutdown.ps1 -FromStateFile`) that runs the same steps after the window is gone. Check `demo-shutdown.log` for the result.

Repeated or overlapping shutdowns are safe: one shutdown runs at a time (named mutex), each step checks whether its work is already done, and a new launcher waits for a previous shutdown to finish before starting.

To preview what shutdown would do without changing anything:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File mes-demo-shutdown.ps1 -DryRun
```

State file: `%LOCALAPPDATA%\MES-Digital-Paperwork\demo-launcher-state.json` (what this session started; kept after shutdown with completion time)  
Shutdown log: `%LOCALAPPDATA%\MES-Digital-Paperwork\demo-shutdown.log`  
Dev logs: `%LOCALAPPDATA%\MES-Digital-Paperwork\mes-demo-dev.log` (stdout) and `mes-demo-dev.err.log` (stderr)

Only one launcher window at a time (global mutex).

## LAN address

Detected automatically via `detect-lan.mjs` (same rules as the packaged launcher — private IPv4, skip virtual adapters). Not hardcoded.

## Does not change

Pi code, production-count API, mDNS implementation, client package, or database data/volumes.
