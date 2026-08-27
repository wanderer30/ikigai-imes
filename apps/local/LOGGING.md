# Operational logging — `@mes/local`

How to write, find, and troubleshoot using application logs on developer machines and client PCs.

This is **not** the same as the in-app **Audit Log** (database table of business events). Ops logs are files on disk for support/debugging.

## How to write logs

```ts
import { createLogger } from "@/lib/logger";

const log = createLogger("submission.actions");

log.info("Something important completed", { submissionId });
log.warn("Recoverable issue", { reason: "…" });
log.error("Operation failed", {
  operation: "createSubmission",
  err, // Error objects include name, message, stack after redaction
});
log.debug("Verbose detail", { … }); // only when MES_LOG_LEVEL=DEBUG
```

Server actions should use `actionFailure()` from [`src/lib/actions/action-result.ts`](src/lib/actions/action-result.ts) for catch blocks — it logs ERROR with `operation` and returns a safe `{ success: false, error }` to the UI.

Do **not** log every function entry/exit. Log meaningful events: failures, auth outcomes, license checks, startup/shutdown, migrate/seed issues.

## Log levels

| Level | When to use |
|-------|-------------|
| DEBUG | Detailed diagnostics during development |
| INFO | Startup, shutdown, license OK, successful login |
| WARN | Recoverable issues, failed login attempts |
| ERROR | Action failures, license failure, uncaught exceptions |

Default minimum level: **INFO** (`MES_LOG_LEVEL`).

## Where logs are stored

| Environment | Directory |
|-------------|-----------|
| Client package (`.exe`) | `<install>/logs/` (next to `launcher.exe`) |
| Local `next dev` / `next start` | `apps/local/logs/` |
| Override | `MES_LOG_DIR` |

### Files

| File | Contents |
|------|----------|
| `app.log` | All levels at or above the configured minimum |
| `error.log` | WARN and ERROR only (easier for support to skim) |
| `launcher.log` | Launcher lifecycle: license, migrate, seed, ready (plain text lines) |

Rotated files appear as `app.log.1`, `app.log.2`, … (same for `error.log`).

## Format

One JSON object per line (NDJSON), for example:

```json
{"ts":"2026-08-25T16:00:00.000Z","level":"ERROR","module":"submission.actions","message":"createSubmission failed","env":"production","version":"0.1.0","host":"PC-NAME","context":{"operation":"createSubmission","errorMessage":"…","err":{"name":"Error","message":"…","stack":"…"}}}
```

Fields: `ts`, `level`, `module`, `message`, `env`, `version`, `host`, optional `context`.

## Rotation / retention

- Max file size: `MES_LOG_MAX_BYTES` (default **5_000_000** ≈ 5 MB)
- Kept rotated files per log: `MES_LOG_MAX_FILES` (default **5**)
- Oldest rotated file is deleted when rotating past the limit

## Configuration

See [`.env.example`](.env.example):

- `MES_LOG_DIR`
- `MES_LOG_LEVEL`
- `MES_LOG_MAX_BYTES`
- `MES_LOG_MAX_FILES`
- `MES_APP_VERSION` (set automatically by the launcher when packaging includes `package.json` version)

## Retrieving logs from a client PC

Ask support / the site contact for:

1. The entire `<install>/logs/` folder (next to `launcher.exe`) — include rotated files (`app.log.1`, etc.).
2. Approximate **date and time** of the issue (local PC clock).
3. App **version** if known (also appears as `version` in NDJSON lines, or from the packaged `package.json` / launcher startup lines in `launcher.log`).

Do not ask for `data/auth-secret.txt`, the SQLite DB, or license private material unless there is a specific, approved reason.

## How to troubleshoot using logs

1. **Locate the relevant log** — Prefer `error.log` for failures; use `launcher.log` if the process never becomes ready; use `app.log` for INFO context around the same timestamp.
2. **Search by timestamp / error** — Filter NDJSON around the reported time, or search for `"level":"ERROR"` / the user-visible toast text.
3. **Identify module / operation** — Read `module` and `context.operation` (e.g. `submission.actions` + `createSubmission`).
4. **Review stack trace / context** — Use `context.err.stack`, `technicalDetail`, and ids (`submissionId`, `formId`, etc.).
5. **Reproduce if possible** — Same user role and form; watch `logs/` while reproducing locally.
6. **Fix the root cause** — Change services/actions; do not empty `catch` to hide the failure.
7. **Verify the fix** — Confirm the happy path works and a forced failure still writes ERROR with a safe UI message.

Correlate toast text with `context.errorMessage` when present.

## Never log

- Passwords / password hashes
- `AUTH_SECRET` or session secrets
- API keys, tokens, cookies
- Database passwords / full connection strings with credentials
- License **private** signing keys
- Full license blobs when avoidable (fingerprints in license-fail messages are OK for support)
- Unnecessary sensitive personal data

Sensitive **context keys** matching `password`, `secret`, `token`, `authorization`, `cookie`, `credential`, `api_key`, `private_key`, `databaseUrl`, `connectionString`, `authSecret`, etc. are automatically replaced with `[redacted]`. Prefer not putting secrets in context at all.

## Ops logs vs AuditLog

| | Ops files (`logs/`) | AuditLog (DB) |
|--|---------------------|---------------|
| Purpose | Support / crash diagnosis | Business compliance trail |
| Content | Technical failures, stacks | Who did what to which entity |
| Audience | Developers / support | Admins in the app UI |
