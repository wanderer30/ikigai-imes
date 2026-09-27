# Raspberry Pi / LAN integration (MES local)

This documents the **server-side** MES pieces for edge production counting.
GPIO / sensor software on the Pi is out of scope.

## Architecture

```text
Raspberry Pi (or simulator)
  → POST /api/devices/production-count  (Bearer device token)
  → MES authenticates device
  → Maps timestamp → production day (06:00) + Management Board time slot
  → Increments that slot's existing "Actual Quantity" SubmissionValue
  → Recalculates Difference / Actual Sum (same rules as the Management Board UI)
  → Dashboard reads the same Actual Quantity fields (no separate Completed counter)
```

## Prerequisites

1. Run migrations and seed users + forms + demo device:

```bash
pnpm --filter @mes/local db:migrate
pnpm --filter @mes/local db:seed
# or just: pnpm --filter @mes/local seed:devices
```

2. Create a **Production Management Board** for the device owner user for today's
   production day (fill Plan Qty / headers as usual). The API returns HTTP 409
   if no same-day board exists.

3. Demo device (from seed):

| Field | Value |
|-------|-------|
| deviceCode | `PI-LINE-01` |
| token | `pi-demo-token-change-me` (see `tools/pi-simulator/.env.example`) |
| owner | `admin` user by default |

Rotate the token before any shared/demo network use.

## API

`POST /api/devices/production-count`

Headers:

```http
Authorization: Bearer <device-token>
Content-Type: application/json
```

Body:

```json
{
  "deviceCode": "PI-LINE-01",
  "quantity": 1,
  "eventId": "PI-LINE-01-000001",
  "timestamp": "2026-09-16T07:30:00.000Z"
}
```

Success:

```json
{
  "success": true,
  "eventId": "PI-LINE-01-000001",
  "acceptedQuantity": 1,
  "slotLabel": "7:00-8:00",
  "submissionId": "...",
  "newActualQty": 38,
  "productionDayKey": "2026-09-16"
}
```

Duplicate `eventId` for the same device returns HTTP **409** with `duplicate: true` and does **not**
increment Actual again.

## Hostname discovery (mDNS)

On Node startup (dev and packaged launcher), MES advertises **`_ikigai-mes._tcp`**
with a **unique instance** per install (not a global `mes-server`).

Confirm identity:

```text
GET http://<mes-lan-ip>:3000/api/devices/identify
→ { "product": "ikigai-mes", "instance": "<MES_INSTANCE>" }
```

This simulator still uses **`MES_URL`** (manual override). That override remains
valid for production Pis when mDNS is blocked.

Env:

| Variable | Default | Meaning |
|----------|---------|---------|
| `MES_INSTANCE` | `{slug\|mes}-{fingerprint}` | Unique instance; Pi should match this when several MES PCs exist |
| `MES_HOSTNAME_SLUG` | launcher `hostnameSlug` | Human prefix for the instance name |
| `MES_MDNS_NAME` | unset | Legacy override of the advertised instance name |
| `MES_MDNS_DISABLE` | unset | Set to `1` to skip advertise |
| `PORT` | `3000` | Advertised HTTP port (TXT `port` matches this) |
| `HOSTNAME` | (launcher sets `0.0.0.0`) | Bind all interfaces for LAN |

### OS / network notes

- Pi and MES must be on the **same LAN/Wi‑Fi**. Guest/AP **client isolation** blocks discovery and HTTP.
- Windows: allow inbound **TCP 3000** (or `PORT`) and **UDP 5353** (mDNS) for Node / `launcher.exe`.
- No Internet required. If mDNS fails, set `MES_URL=http://<lan-ip>:3000` (do not edit Python).
- After DHCP IP change, mDNS should advertise the new LAN IPv4; `MES_URL` with a stale IP will not.

## Simulator (Windows)

```bat
cd apps\local
copy tools\pi-simulator\.env.example tools\pi-simulator\.env
tools\pi-simulator\simulate-production.bat 10 1
```

Continuous:

```bat
tools\pi-simulator\simulate-production.bat continuous 1
```

Or:

```bash
pnpm --filter @mes/local exec tsx tools/pi-simulator/simulate-production.ts 10 1
```

After counts, open the owner's Management Board for the day — the matching time
row's **ACTUAL Qty** and **DIFFERENCE** should update. Refresh the dashboard to
see aggregated Actual Quantity.
