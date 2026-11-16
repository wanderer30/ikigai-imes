# Developer guide — `@mes/local`

Standards for contributing to the offline manufacturing paperwork app. Prefer reliability and consistency over clever abstractions.

A new developer should be able to use this guide (plus [`LOGGING.md`](./LOGGING.md) and [`tools/README.md`](./tools/README.md)) to find where code lives, how to change it safely, and how to diagnose client issues—without asking the original author.

Audit snapshot of the hardening work: [`FINAL_REPORT.md`](./FINAL_REPORT.md).

---

## Project structure

### Monorepo

| Path | Role |
|------|------|
| [`apps/local`](./) | **Product** — offline / LAN paperwork app (MySQL in dev, SQLite in `.exe`) |
| [`apps/demo`](../demo) | Vercel cookie-backed demo (no durable DB) |
| [`packages/shared`](../../packages/shared) | Shared helpers (dates, form enums, `safeCallbackUrl`) |
| [`packages/store`](../../packages/store) | `DataStore` abstraction (`PrismaStore` / `CookieStore`) |
| [`packages/ui`](../../packages/ui) | **Orphaned** — not wired into apps after Phase 5; do not add new deps on it without a deliberate revive |

### Inside `apps/local`

| Path | What belongs here |
|------|-------------------|
| `src/app/(protected)/…` | Authenticated App Router pages |
| `src/app/login/`, `error.tsx`, `global-error.tsx` | Auth + error boundaries |
| `src/components/…` | UI (forms, layout, records, users) |
| `src/lib/actions/*.actions.ts` | Server Actions (auth-gated mutations / reads) |
| `src/lib/services/*.service.ts` | Business logic + Prisma |
| `src/lib/validation/` | Zod schemas at the action/service boundary |
| `src/lib/constants/` | Form names, departments, feature flags, audit actions |
| `src/lib/logger.ts`, `db.ts`, `auth.ts`, `session.ts` | Infrastructure |
| `prisma/` | MySQL schema + migrations (dev) |
| `prisma-sqlite/` | SQLite schema + migrations (client package) |
| `tools/` | Launcher, packaging (`exe:build`), licensing helpers |
| `docs/LICENSING.md` | Production license / fingerprint / fixture reference |
| `logs/` | Dev ops logs (gitignored; created at runtime) |
| `data/` | Dev/runtime data only if present (gitignored) |

**Rule:** Server Actions stay thin: **auth → service → audit → `{ success, data \| error }`**. Do not put Prisma queries in React components.

### Lib layout (accepted root helpers)

These live at `src/lib/` root on purpose (no mass move required):

- `audit-helpers.ts` — map session → audit actor fields
- `submission-access.ts` — can view/edit submission rules
- `constants.ts` — small cross-cutting UI labels (status badges, etc.)
- `db.ts`, `auth.ts`, `session.ts`, `logger.ts` — infrastructure

Prefer putting **new** domain constants under `lib/constants/` and new services under `lib/services/`.

---

## Coding standards

### Naming

- Files: `kebab-case` for utilities; **PascalCase for new React components**; `*.service.ts` / `*.actions.ts` for backend layers.
- Existing kebab-case `*-page-client.tsx` / `*-form.tsx` page clients are **grandfathered** until a dedicated rename PR.
- Functions: `verbNoun` (`createSubmission`, `getAssemblyDayPacket`).
- DB: Prisma models stay PascalCase; never invent a third naming scheme.
- Form display titles: use `*_FORM_NAME` / `ASSEMBLY_DEDICATED_FORM_NAMES` — do not duplicate string literals for the same form.

### Layering

1. **UI** calls Server Actions (or loads data in RSC via services).
2. **Actions** check session (`requireAuth` / `requireAdmin` / `requireDeveloper` **inside** `try`), call services, write AuditLog when needed, return `actionOk` / `actionFailure`.
3. **Services** own Prisma and business rules; throw user-safe `Error` for expected failures.
4. **Validation** via Zod in `lib/validation/` (or dedicated-form helpers) — not ad-hoc string checks scattered in the UI.

---

## Error handling

1. Services **throw** `Error` with a clear user-safe message for business failures (e.g. `"Submission not found"`). Let Prisma/system errors bubble unchanged.
2. Actions **catch** with `actionFailure()` from [`src/lib/actions/action-result.ts`](./src/lib/actions/action-result.ts) so failures are logged and returned as `{ success: false, error }`. Prefer `actionOk(data)` for success.
3. **User vs log:** `actionFailure` keeps Zod and short business messages for the UI; technical driver/DB noise is replaced by the action’s `fallback` (e.g. `"Unable to save the record. Please try again."`). Full error + stack always go to `logs/`.
4. Never swallow errors silently in actions. Empty `catch` is only acceptable for non-critical client prefs (e.g. corrupt localStorage drafts).
5. Do not return stack traces or SQL details to the UI. RSC pages that must fail hard should `createLogger(...).error(...)` then rethrow — never map unexpected DB errors to `notFound()`.
6. Client React boundaries (`error.tsx` / `global-error.tsx`) report to `reportClientErrorAction` (rate-limited) so crashes also land in `logs/`.

---

## Logging

Full guide: **[`LOGGING.md`](./LOGGING.md)** (levels, rotation, redaction, client PC retrieval).

Quick start:

```ts
import { createLogger } from "@/lib/logger";
const log = createLogger("submission.actions");
log.error("create failed", { submissionId, err });
```

| Level | Use for |
|-------|---------|
| DEBUG | Verbose diagnostics (off by default) |
| INFO | Lifecycle / successful login / ready |
| WARN | Recoverable issues, failed logins |
| ERROR | Action failures, license fail, crashes |

**Client PC:** `<install>/logs/` (`app.log`, `error.log`, `launcher.log`). Dev: `apps/local/logs/`. Override with `MES_LOG_DIR`.

**AuditLog** (DB) is separate — business/compliance events, not a substitute for ops logs.

To diagnose a client issue: collect the whole `logs/` folder + approximate time + app version → open `error.log` → find `module` / `context.operation` / `err.stack` (see [Troubleshooting](#troubleshooting) below).

---

## Configuration

| Source | Purpose |
|--------|---------|
| [`apps/local/.env.example`](./.env.example) | Documented defaults — copy to `.env.local` for dev |
| `.env.local` | Local secrets (`DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`) — never commit |
| Launcher (client `.exe`) | Sets `AUTH_SECRET` from `data/auth-secret.txt`, `DATABASE_URL` (SQLite), `AUTH_URL` (LAN IP), `MES_LOG_DIR`, `MES_APP_VERSION`, `HOSTNAME=0.0.0.0` |

Optional log env vars: `MES_LOG_DIR`, `MES_LOG_LEVEL`, `MES_LOG_MAX_BYTES`, `MES_LOG_MAX_FILES` (see `.env.example`).

Never commit real secrets. Client installs get `AUTH_SECRET` from `data/auth-secret.txt` via the launcher (Windows ACL restricted when possible).

---

## Database

- Dev: MySQL via Docker (`127.0.0.1:3307`) — schema in `prisma/`
- Client exe: SQLite — schema in `prisma-sqlite/`
- Keep models in sync. Run `pnpm --filter @mes/local schema:check` after schema edits.
- Prefer Prisma query API; **no string-built SQL**.
- Authorization for submissions lives in services + `submission-access.ts` — do not trust the client for role checks.
- **Client package seed:** launcher runs `seed.cjs` (users/roles) plus Assembly form seeds (`seed-management-board.cjs`, `seed-defect-loss.cjs`, `seed-pcr-assembly.cjs`). Those are compiled in `tools/build-exe.ts` from `prisma/seeds/*.ts`. If Fill Forms → Assembly is empty on a client PC, rebuild/redeploy the package (or ensure those seed scripts ran — check `logs/launcher.log`).

---

## Auth

- NextAuth Credentials + JWT.
- Role/status refreshed from DB about every 60s; deactivated users lose access.
- Post-login redirects must go through `safeCallbackUrl()` (relative paths only).

---

## Security (known risks)

Deferred product/packaging items — do not “fix” casually in a cleanup PR:

- Default seed passwords (`admin`/`admin123`, `user`/`user123`) on LAN-exposed HTTP installs — needs first-login force-change or random per-install passwords.
- `data/auth-secret.txt` is plaintext on disk (launcher tightens Windows ACL; DPAPI/keystore still future).
- No TLS / cookie `Secure` on shop-floor HTTP (intentional for tablet Wi‑Fi until HTTPS is a product choice).
- No login rate limiting / lockout.
- `trustHost: true` and unauthenticated tablet QR URL discovery — intentional for multi-host LAN access.

---

## Personnel names (seed-on-read)

`getFormPersonnelNames()` and the configure personnel page call `seedDefaultPersonnelNamesIfEmpty()` before listing names. That write-on-read is **intentional for now** so first Assembly fill has worker/nurse dropdowns without a separate migrate/seed step. Do not remove it without replacing the seed path (e.g. launcher/migrate seed) or dropdowns may be empty on fresh installs.

---

## Adding features

### Generic feature (CRUD / page)

1. Add or extend a **service** in `src/lib/services/` (Prisma + rules).
2. Add **Zod** in `src/lib/validation/` if accepting structured input.
3. Add a thin **Server Action** in `src/lib/actions/` using `actionOk` / `actionFailure`, with auth **inside** `try`.
4. Add **AuditLog** via `logEvent` for meaningful mutations.
5. Wire UI under `src/components/` and a route under `src/app/(protected)/`.
6. Prefer existing layout (`AppShell`, `AppHeader`, toasts via Sonner).

### Dedicated paper form

1. Seed fields/labels under `prisma/seeds/` (and keep SQLite seed path in sync for packaging).
2. Add constants under `src/lib/constants/` (including `*_FORM_NAME`).
3. Hook + form UI under `src/components/forms/<name>/`.
4. Reuse `optionalNumberNonNegative` / `FormFieldRef` from `src/lib/utils/dedicated-form-helpers.ts`.
5. Wire fill/edit through `DedicatedFormRenderer` if it should support edit/view like Assembly forms.
6. If it participates in the Assembly day packet, add it to `ASSEMBLY_DEDICATED_FORM_NAMES` in `lib/types/dedicated-form-edit.ts` (packet + department fill order import that list / the same constants).

---

## Troubleshooting

Practical workflow when something fails on a client PC or in local:

1. **Locate the relevant log** — Client: `<install>/logs/`. Dev: `apps/local/logs/`. Prefer `error.log`; use `launcher.log` if the app never starts.
2. **Search by timestamp / error** — Ask for approximate time; search NDJSON for `"level":"ERROR"` or the toast text.
3. **Identify module / operation** — Fields `module` and `context.operation` (e.g. `submission.actions` / `createSubmission`).
4. **Review stack / context** — `context.err.stack`, ids (`submissionId`, `formVersionId`), `technicalDetail`.
5. **Reproduce if possible** — Same role, form, and production day; watch `logs/` while reproducing.
6. **Fix the root cause** — Prefer service/action fixes; do not hide failures by emptying `catch`.
7. **Verify** — Confirm success path + a forced failure still logs ERROR and shows a safe UI message. Run `pnpm --filter @mes/local test` (and lint/tsc as needed).

More detail: [`LOGGING.md`](./LOGGING.md).

---

## Testing expectations

- Add focused unit tests for pure helpers (callback URL, action error shaping, date/day keys, logger).
- Run: `pnpm --filter @mes/local test`, `pnpm --filter @mes/local lint`, `pnpm --filter @mes/local schema:check`, `pnpm --filter @mes/local exec tsc --noEmit`.
- `pnpm --filter @mes/local build` needs a reachable MySQL for prerender; compile/typecheck can succeed while prerender fails if Docker is down.
- Manual smoke: login, submit one form, open records, check `logs/app.log` after a forced failure.

---

## Packaging / support

See [`tools/README.md`](./tools/README.md). On a client PC, ask support to collect the entire `logs/` folder + note the app version and approximate time of the issue.
