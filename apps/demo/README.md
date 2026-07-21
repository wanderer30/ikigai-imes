# @mes/demo — Vercel session-cookie demo

Ephemeral demo of Digital Paperwork. **No database.** All business data is stored in browser **session cookies** (chunked + compressed) and is cleared when the browser session ends or the user clicks **Reset demo**.

## Local run

```bash
# from monorepo root
pnpm install
cp apps/demo/.env.example apps/demo/.env.local
# set AUTH_SECRET
pnpm dev:demo
```

Open http://localhost:3001

### Accounts

| Username | Password | Role |
|----------|----------|------|
| admin | admin123 | Admin |
| user | user123 | Standard User |

## Vercel

1. Create a Vercel project from this repo.
2. **Root Directory:** `apps/demo` (recommended), **or** keep repo root and use:
   - Install: `pnpm install`
   - Build: `pnpm --filter @mes/demo build`
3. Enable **pnpm** (Vercel detects `packageManager` / `pnpm-lock.yaml`).
4. Env vars:
   - `AUTH_SECRET` (required, ≥32 chars)
   - `AUTH_URL` (optional production URL)
5. Do **not** set `DATABASE_URL`.

See root [README.md](../../README.md) for monorepo overview.
