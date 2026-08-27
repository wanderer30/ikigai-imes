# Final report — Phases 1–6 (`@mes/local`)

Handoff summary after the audit and hardening series. Living developer rules: [`DEVELOPER.md`](./DEVELOPER.md). Ops logging detail: [`LOGGING.md`](./LOGGING.md).

## Project health

**Good for production support and onboarding**, with known security product follow-ups (default passwords, LAN HTTP). Architecture is consistent (UI → actions → services → Prisma), failures are observable in durable logs, and a new developer can navigate from the docs without tribal knowledge for routine work.

## Major improvements

- Durable NDJSON ops logging (`app.log` / `error.log` / `launcher.log`) with rotation and redaction
- Standardized `actionOk` / `actionFailure` across server actions; auth inside `try`
- Safe user-facing errors vs technical log detail
- Auth hardening: JWT role/status refresh; `safeCallbackUrl`; Docker MySQL bound to localhost
- Assembly form helpers / shared constants; schema parity check
- Client error boundaries report into server logs (rate-limited)
- Startup DB probe + process lifecycle logging (including SIGTERM/SIGINT)
- Developer handoff docs (this file + expanded DEVELOPER / LOGGING)

## Bugs fixed

- Records detail mapping unexpected DB errors to `notFound()` (now log + rethrow)
- Auth outside `try` causing unhandled server-action throws on session expiry
- Same-day duplicate checks silently skipped on failure (now warn + abort)
- Unhandled promise rejections on tablet QR / empty login-audit catch
- Protected layout department fetch could take down the whole shell (soft-fail + log)
- Docker healthcheck password drift vs `MYSQL_ROOT_PASSWORD`
- Duplicate Toaster; unused imports / dead UI stubs
- **Client package:** launcher only seeded users/roles — Assembly paper forms never created (Fill Forms empty). Packaging now ships and runs Management Board / Defect Loss / PCR Assembly seeds.

## Security fixes

- Open redirect via `callbackUrl` blocked (`safeCallbackUrl`)
- Seed/launcher stopped printing default passwords (accounts still seeded — see remaining)
- Log redaction expanded (`databaseUrl`, `connectionString`, `authSecret`, etc.)
- Windows ACL on `auth-secret.txt` after write
- `reportClientErrorAction` rate-limited against LAN log spam
- `updateSubmissionStatusAction` uses `requireAdmin` at the action boundary
- `.gitignore` for `auth-secret.txt` and `apps/local/data/`
- Unused `@mes/ui` removed from app dependency wiring

## Refactoring

- Shared dedicated-form helpers and Assembly form name constants
- Action result helpers centralized; tablet-access / reports action shapes aligned
- Conservative cleanup of dead files (`papyrus.ts`, unused form client, unused shadcn stubs)
- ESLint ignores for `client packages/**` and packaged CommonJS tools

## Logging

Custom zero-dep logger in [`src/lib/logger.ts`](./src/lib/logger.ts):

- Levels: DEBUG / INFO / WARN / ERROR (default INFO)
- Files under `MES_LOG_DIR` or `<install>/logs/` / `apps/local/logs/`
- Size-based rotation (`MES_LOG_MAX_BYTES` / `MES_LOG_MAX_FILES`)
- Sensitive context keys redacted; stacks on `Error` in context
- Wired from instrumentation, `actionFailure`, auth, license, audit write failures, launcher, client error reports

## Testing

Recorded at Phase 6 handoff (2026-08-26):

| Check | Result |
|-------|--------|
| `pnpm --filter @mes/local test` | **16 pass** (logger, action-result, safe-callback-url) |
| `pnpm --filter @mes/local exec tsc --noEmit` | **Clean** |
| `pnpm --filter @mes/local lint` | **Clean** (0 errors) |
| `pnpm --filter @mes/local build` | Compile + typecheck OK; prerender **failed** without MySQL on `localhost:3307` (environment; not a code regression) |

## Remaining issues

Requires product / manual developer decisions:

- Default seed passwords on LAN HTTP (force-change or random per install)
- TLS / cookie `Secure` for shop-floor HTTPS
- DPAPI or OS keystore for `AUTH_SECRET`
- Login rate limiting / lockout
- Orphaned `packages/ui` folder (deps already removed)
- Grandfathered kebab-case page-client filenames
- Personnel seed-on-read write path
- Soft same-day packet queries still relatively broad
- No automatic DB retry/backoff for transient blips

## Future developer rules

1. Keep Server Actions thin: auth inside `try` → service → audit → `actionOk` / `actionFailure`.
2. No Prisma in React components; no string-built SQL.
3. Throw user-safe business errors from services; let system errors bubble; never return stacks to the UI.
4. Log failures with `module` / `operation` / ids / `err`; never log passwords or secrets.
5. Use `*_FORM_NAME` constants; keep MySQL and SQLite schemas in sync (`schema:check`).
6. Post-login redirects only via `safeCallbackUrl`.
7. Prefer fixing root causes over empty `catch` blocks.
8. Add focused unit tests for pure helpers; run test / lint / tsc before packaging.
9. On client issues: collect entire `logs/` + time + version; follow the troubleshooting workflow in DEVELOPER.md.
10. Do not casually “fix” deferred security items (default passwords, TLS, DPAPI) without a product plan.
