# Raspberry Pi → MES Integration Guide

For the Raspberry Pi / edge developer. This document matches the **implemented** MES local API in `@mes/local` (verified against source). Do not invent alternate routes or auth schemes.

MES remains responsible for production day, time slot, Actual Qty, and Difference. The Pi only reports: *“this device detected N finished product(s).”*

---

## 1. Endpoint

| Item | Value |
|------|--------|
| Method | `POST` |
| Path | `/api/devices/production-count` |
| Full URL (local) | `http://<mes-host>:3000/api/devices/production-count` |
| Content-Type | `application/json` |
| Auth | `Authorization: Bearer <device-token>` |

Source: `apps/local/src/app/api/devices/production-count/route.ts`  
Middleware allowlist: `/api/devices/*` is public to session auth; the route still requires a valid **device** Bearer token (`apps/local/src/lib/auth.config.ts`).

There is **no** HTTPS requirement in the current local LAN deployment; use HTTP on the LAN unless you terminate TLS elsewhere.

---

## 2. Authentication

### Header

```http
Authorization: Bearer <plaintext-device-token>
```

- Scheme is case-insensitive `Bearer` followed by whitespace and the token (`/^Bearer\s+(.+)$/i`).
- Missing / empty Authorization → **401** `"Missing device authentication token"` (`code: "UNAUTHORIZED"`).
- Unknown `deviceCode` → **401** `"Unknown device"` (`code: "UNAUTHORIZED"`).
- Wrong token → **401** `"Invalid device credentials"` (`code: "UNAUTHORIZED"`).
- Device exists but `isActive = false` → **403** `"Device is inactive"` (`code: "DEVICE_INACTIVE"`).

The token is compared with `bcrypt.compare` against `Device.tokenHash`. **Never** send MES user passwords (`admin` / etc.). The Pi must not access the database.

Source: `authenticateDevice` in `device-production-count.service.ts`.

---

## 3. Device registration (MES side — not done on the Pi)

There is **no** HTTP “register device” API. A MES operator / developer creates a `Device` row in the MES database.

### Fields that matter to the Pi

| DB field | Purpose |
|----------|---------|
| `deviceCode` | Unique string the Pi sends in every JSON body (e.g. `PI-LINE-01`) |
| `tokenHash` | bcrypt hash of the plaintext token configured on the Pi |
| `ownerUserId` | MES user whose **ACTIVE** Management Board receives counts |
| `lineCode` | Assembly line key `"1"` / `"2"` / `"3"` (set in iMES **Devices**) |
| `isActive` | Must be `true` |

### Device Management (production)

Admins register each Raspberry Pi under **Devices** in iMES:

1. Register device (`deviceCode`, display name).
2. Assign Assembly Line 1, 2, or 3 (`lineCode`).
3. Activate / deactivate as needed.
4. On register (or Rotate token), copy the **one-time plaintext token** into that Pi’s `/etc/ikigai-mes/relaylog.env` as `DEVICE_TOKEN`. SQLite stores only `tokenHash`.

Existing devices and tokens are preserved across updates unless you explicitly rotate. Packaged first-launch still provisions `PI-LINE-01` from `data/pi-device-token.txt` without clearing an operator-assigned `lineCode`; assign Line 1 in **Devices** before relying on Assembly Line 1 Actual.

### Demo device (dev / simulator only)

Seeded by `pnpm --filter @mes/local seed:devices` (`prisma/seeds/devices.ts`):

| Setting | Demo value |
|---------|------------|
| `deviceCode` | `PI-LINE-01` |
| Plaintext token | `pi-demo-token-change-me` |
| Owner | `admin` user (or first user) |
| `lineCode` | `null` on first create |

**Rotate this token before any shared or production use.**

### Packaged client (first launch)

The launcher writes a **per-install** plaintext token to `data/pi-device-token.txt` (NTFS ACL restricted; not logged; not passed into the Next.js process). `seed-devices.cjs` bcrypt-hashes that token into `Device.tokenHash` for `PI-LINE-01` owned by `admin`. Prefer managing line assignment and additional Pis via **Devices** rather than SQL.

---

## 4. Request body

Validated by Zod (`device-production-count.schema.ts`):

| Field | Type | Rules |
|-------|------|--------|
| `deviceCode` | string | Required, trimmed, length 1–64 |
| `quantity` | number | Required integer, **≥ 1**, **≤ 1000** |
| `eventId` | string | Required, trimmed, length 1–128; unique per device |
| `timestamp` | string | Required, trimmed, non-empty; parsed with `new Date(...)` |

Example:

```json
{
  "deviceCode": "PI-LINE-01",
  "quantity": 1,
  "eventId": "PI-LINE-01-000042-1726462800000",
  "timestamp": "2026-09-16T02:15:30.000Z"
}
```

Validation failures → **400** with `{ "success": false, "error": "<zod messages>", "code": "INVALID_INPUT" }`.

Typical quantity for a light-sensor edge pulse is **`1`**. Larger values are allowed up to 1000 if you batch, but prefer one event per physical piece for audit clarity.

---

## 5. `eventId` generation (idempotency)

MES stores `@@unique([deviceId, eventId])`. The **same** `(device, eventId)` must never increment Actual twice.

### Rules for the Pi

1. Generate a **new** `eventId` for every distinct physical detection (or logical count).
2. On network failure / timeout / 5xx, **retry the same request body** (same `eventId`) — safe.
3. Do **not** mint a new `eventId` for a retry of the same detection, or you will double-count.

### Suggested format

Any unique string ≤ 128 chars. The MES simulator uses:

```text
{deviceCode}-{seq:06d}-{runStartMs}
```

Example: `PI-LINE-01-000001-1789529276449`

Alternatives: UUID v4, or `{deviceCode}-{monotonic-counter}` persisted on the Pi across reboots.

### Duplicate response

HTTP **409**, body includes `"success": true`, `"duplicate": true` and `"code": "DUPLICATE"`. Actual Qty is **not** incremented again.

After authentication and a valid timestamp parse, MES looks up `(deviceId, eventId)` **before** production-day, Line No., and ACTIVE-board checks:

| Existing row | Response | Actual Qty |
|--------------|----------|------------|
| Same quantity **and** same timestamp | HTTP **409**, `success: true`, `duplicate: true`, `code: "DUPLICATE"` (Pi treats as ack) | Unchanged |
| Different quantity **or** timestamp | HTTP **409**, `success: false`, `code: "EVENT_ID_CONFLICT"` (permanent reject) | Unchanged; original event not modified |
| None | Continue to day / board / accept path | — |

So an already-accepted event still returns `DUPLICATE` after the 06:00 Asia/Manila rollover or after its board was archived. A wrong or missing token still gets **401** `UNAUTHORIZED` (duplicates are never revealed unauthenticated).

Do **not** treat every 409 as a duplicate. Check `duplicate === true` / `code === "DUPLICATE"` vs permanent codes such as `EVENT_ID_CONFLICT`, `HISTORICAL_DAY`, `LINE_MISMATCH` (see §8).

---

## 6. `timestamp`

- Send an ISO-8601 datetime string **with offset** (preferred), e.g. `2026-09-19T08:30:00+08:00`, or UTC `…Z`.
- MES parses with `new Date(timestamp)`. Invalid → **400** `"Invalid timestamp"`.
- Production day and slot mapping always use **Asia/Manila** wall-clock (06:00 Manila day boundary), independent of the MES host OS timezone.
- Prefer the detection time, not “time of successful HTTP response.”
- Keep Pi clock reasonably synced (NTP). Large clock skew can map to the wrong slot or day.

### Current-day only

If the event’s production day ≠ the **current** ACTIVE production day on the MES server → **409** with `code: "HISTORICAL_DAY"` (historical days cannot receive device counts). Do not backfill yesterday via this API. A count made before 06:00 but delivered after 06:00 is rejected this way; the Pi must keep it locally for manual review rather than discard it.

---

## 7. Success responses

### New event accepted (HTTP 200)

```json
{
  "success": true,
  "eventId": "PI-LINE-01-000001-1789529276449",
  "acceptedQuantity": 1,
  "slotLabel": "10:00-10:30",
  "submissionId": "cmu3h3gkr0001lp6wjzutfhu0",
  "newActualQty": 8,
  "productionDayKey": "2026-09-16"
}
```

### Duplicate event (already processed) — HTTP 409

```json
{
  "success": true,
  "duplicate": true,
  "code": "DUPLICATE",
  "eventId": "PI-LINE-01-000001-1789529276449",
  "acceptedQuantity": 1,
  "slotLabel": "10:00-10:30",
  "submissionId": "cmu3h3gkr0001lp6wjzutfhu0",
  "productionDayKey": "2026-09-16"
}
```

Note: duplicates omit `newActualQty`. Treat **200** (new) and **409** + `duplicate: true` (`code: "DUPLICATE"`) as delivered for the Pi’s retry logic. A new accept (200) has no `code` field.

What MES does on accept: increments the ACTIVE Management Board field `{slotLabel} — Actual Quantity` and recalculates Difference / running sums. The Pi does **not** choose Plan, Defect, or slot labels.

---

## 8. Error responses

Every error body has a stable machine-readable `code`. HTTP statuses are unchanged from earlier versions; the Pi should decide what to do from `code`, because one status (for example 409) can mean different things.

```json
{
  "success": false,
  "error": "human-readable message",
  "code": "BOARD_NOT_ACTIVE"
}
```

`error` is for people and may change wording; `code` is the contract.

| `code` | HTTP | When (from implementation) | Class |
|--------|------|----------------------------|-------|
| `DUPLICATE` | 409 | `eventId` already accepted for this device (body is the success shape with `duplicate: true`) | Delivered |
| `BOARD_NOT_ACTIVE` | 409 | Board stopped being ACTIVE between lookup and write (`"Board is no longer ACTIVE; refresh and retry"`) | Retryable |
| `BOARD_NOT_ACTIVE` | 404 | ACTIVE board submission vanished mid-flight (rare); a retry resolves the board again | Retryable |
| `HISTORICAL_DAY` | 409 | Event belongs to a previous production day (06:00 Asia/Manila boundary) | Permanent |
| `EVENT_ID_CONFLICT` | 409 | Same `eventId` already accepted with a **different** quantity or timestamp | Permanent |
| `LINE_MISMATCH` | 409 | Board Line No. differs from the device `lineCode` | Permanent |
| `INVALID_INPUT` | 400 | Body is not valid JSON (`"Request body must be valid JSON"`); body fails validation; or `"Invalid timestamp"` | Permanent |
| `UNAUTHORIZED` | 401 | Missing Bearer token; unknown `deviceCode`; wrong token | Configuration |
| `DEVICE_INACTIVE` | 403 | Device exists but `isActive = false` | Configuration |
| `INTERNAL_ERROR` | 500 | Unhandled server error (database down, timeouts, …); unknown slot; missing board field | Retryable |
| `INTERNAL_ERROR` | 409 | Resolved submission is not a Management Board (server data problem) | Retryable |

Unexpected errors are always `INTERNAL_ERROR` with the generic message `"Failed to record production count"`; the MES never labels an unknown failure as permanent.

---

## 9. Retry behavior (recommended on the Pi)

Every event stays in the Pi’s local store until it reaches a final state. Nothing is deleted just because a request failed.

| Response | Pi action | Final state |
|----------|-----------|-------------|
| **200** (new accept) | Mark delivered | Acknowledged |
| `DUPLICATE` (409, `duplicate: true`) | Mark delivered; never resend with a new `eventId` | Acknowledged |
| Timeout / connection error / no MES found | Keep; retry **same** JSON + same `eventId` with exponential backoff | — |
| `INTERNAL_ERROR` (usually 500) | Keep; retry with backoff | — |
| `BOARD_NOT_ACTIVE` (409 / 404) | Keep; retry with backoff (the MES opens the correct ACTIVE board on retry) | — |
| Any other 5xx, or an error body with no `code` | Keep; retry with backoff (treat as retryable) | — |
| `UNAUTHORIZED` (401) / `DEVICE_INACTIVE` (403) | **Retain**; retry slowly and log a clear configuration error until the token or device is fixed; do not drop | — |
| `HISTORICAL_DAY` (409) | Stop retrying; retain locally as **rejected** for manual review | Rejected (retained) |
| `EVENT_ID_CONFLICT` (409) | Stop retrying; retain as **rejected** (same `eventId`, different payload) | Rejected (retained) |
| `LINE_MISMATCH` (409) | Stop retrying; retain as **rejected**; fix device `lineCode` or board Line No. in **Devices** | Rejected (retained) |
| `INVALID_INPUT` (400) | Stop retrying; retain as **rejected** (indicates a Pi bug or bad clock data) | Rejected (retained) |

Rejected events are never re-sent automatically and never silently deleted.

MES is designed so **at-least-once** delivery with stable `eventId` is safe.

---

## 10. Hostname / LAN discovery (mDNS)

Default HTTP port: **3000** (`PORT` env on MES). The Pi should **not** hard-code a laptop IP in Python.

### How MES advertises

On Node startup (dev and packaged `launcher.exe`), MES publishes **mDNS / Bonjour**:

| Item | Value |
|------|--------|
| Service type | `_ikigai-mes._tcp` |
| Instance name | Unique per installation (see below) |
| TXT `product` | `ikigai-mes` |
| TXT `app` | `mes-digital-paperwork` |
| TXT `instance` | Same as the instance name |
| TXT `port` | Actual HTTP port (usually `3000`) |
| Address | This PC’s LAN IPv4 (skips Docker/WSL/Hyper-V/loopback when possible) |

Disable advertise: `MES_MDNS_DISABLE=1`.

### Instance name (`MES_INSTANCE`)

Deterministic per PC / install — **not** a global `mes-server` (that would collide if two MES PCs share a LAN).

1. `MES_INSTANCE` if set (explicit override).
2. Else `MES_MDNS_NAME` if set (legacy advertise-name override).
3. Else `{MES_HOSTNAME_SLUG or "mes"}-{12-char machine fingerprint}`.

The packaged launcher sets `MES_HOSTNAME_SLUG` from `config/app-config.json` (`hostnameSlug`, e.g. `stanley-01`) and `MES_INSTANCE` to that composed value. The Pi should **select** a server with `MES_INSTANCE=<that value>` when more than one MES is on the network. Do **not** pick an arbitrary instance.

### Identity check (before sending the device token)

```http
GET /api/devices/identify
```

Unauthenticated, no side effects. Example:

```json
{
  "product": "ikigai-mes",
  "instance": "stanley-01-abcdef012345"
}
```

Does **not** return tokens, users, or database details. Device Bearer auth is unchanged on `POST /api/devices/production-count`.

### Pi configuration (no Python source edits)

`relaylog.py` reads these from the environment or `/etc/ikigai-mes/relaylog.env`, and queues every press offline before sending. Deployment, queue behaviour and rollback: [RPI_OFFLINE_QUEUE.md](./RPI_OFFLINE_QUEUE.md).

Prefer a small env file on the Pi:

```text
# Optional manual override — skips mDNS when set
# MES_URL=http://192.168.x.x:3000

# Required when more than one MES is on the LAN
MES_INSTANCE=stanley-01-abcdef012345

DEVICE_CODE=PI-LINE-01
DEVICE_TOKEN=<secret>
```

**`MES_URL` remains a valid manual override** (DHCP/static IP, or if mDNS is blocked). Discovery is the default path; `MES_URL` is the escape hatch.

If `MES_URL` is unset, the Pi should browse `_ikigai-mes._tcp`, match TXT `product=ikigai-mes` (and `MES_INSTANCE` when set), resolve the advertised IPv4+port, call `GET /api/devices/identify`, then POST counts.

### Network requirements

- Pi and MES PC on the **same LAN / router / Wi‑Fi**.
- **TCP** to the MES HTTP port (default **3000**) — production-count and identify.
- **UDP 5353** (mDNS) — discovery. Allow this in Windows Firewall for Node / `launcher.exe` (inbound).
- **Wi‑Fi client/AP isolation** (guest Wi‑Fi, “AP isolation”, “client isolation”) **blocks** both mDNS and Pi→PC HTTP. Turn it off on the shop-floor SSID.
- No Internet required.

If discovery finds **zero** servers: do not POST; retry later.  
If it finds **multiple** and `MES_INSTANCE` is unset or matches none: do not guess; set `MES_INSTANCE` or `MES_URL`.

Same-machine testing: `http://localhost:3000`. Tablets: launcher-printed LAN URL.

---

## 11. curl example

```bash
curl -sS -X POST "http://127.0.0.1:3000/api/devices/production-count" \
  -H "Authorization: Bearer pi-demo-token-change-me" \
  -H "Content-Type: application/json" \
  -d "{
    \"deviceCode\": \"PI-LINE-01\",
    \"quantity\": 1,
    \"eventId\": \"PI-LINE-01-manual-001\",
    \"timestamp\": \"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)\"
  }"
```

Repeat the **exact** same body to verify `duplicate: true`.

---

## 12. Python example

```python
#!/usr/bin/env python3
"""Minimal production-count client for MES (stdlib only)."""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

# Manual override. Production Pi should discover `_ikigai-mes._tcp` when unset.
MES_URL = os.environ.get("MES_URL", "http://localhost:3000").rstrip("/")
DEVICE_CODE = os.environ.get("DEVICE_CODE", "PI-LINE-01")
DEVICE_TOKEN = os.environ.get("DEVICE_TOKEN", "pi-demo-token-change-me")
ENDPOINT = f"{MES_URL}/api/devices/production-count"


def send_count(event_id: str, quantity: int = 1) -> tuple[int, dict]:
    body = {
        "deviceCode": DEVICE_CODE,
        "quantity": quantity,
        "eventId": event_id,
        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
    }
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=data,
        method="POST",
        headers={
            "Authorization": f"Bearer {DEVICE_TOKEN}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return resp.status, payload
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            payload = {"success": False, "error": raw}
        return e.code, payload


def main() -> None:
    # Unique per detection; reuse on retry
    event_id = f"{DEVICE_CODE}-{int(time.time() * 1000)}"
    status, payload = send_count(event_id, 1)
    print(status, json.dumps(payload, indent=2))

    # Idempotent retry — MES returns HTTP 409 + duplicate:true
    status2, payload2 = send_count(event_id, 1)
    print(status2, json.dumps(payload2, indent=2))
    assert status2 == 409
    assert payload2.get("duplicate") is True


if __name__ == "__main__":
    main()
```

---

## 13. What the Pi must not do

- Do not embed MES business logic (plans, defects, slot math, production-day rules).
- Do not open the MySQL/SQLite database.
- Do not use interactive user login / JWT for counting.
- Do not invent a second “completed” counter API — only this endpoint.

---

## 14. Production deployment procedure (client PC + one or more Pis)

Use this as the single practical checklist. Offline queue details remain in [RPI_OFFLINE_QUEUE.md](./RPI_OFFLINE_QUEUE.md).

1. **Build client package** on the vendor machine: `apps/local/tools/create-client-package.bat` (Node 22, committed lockfile).
2. **Issue and activate license** on the client PC: run `fingerprint.bat` → issue `license-key.txt` → place under `licenses\` → start once so `license.json` is written.
3. **Launch iMES:** allow Windows Firewall **TCP 3000** and **UDP 5353**; ensure the Wi‑Fi AP is not client-isolated; start `launcher.exe`; confirm the app opens and mDNS advertises (or `GET /api/devices/identify` succeeds from the LAN).
4. **Register each Pi in iMES (Devices):** create device → assign Assembly Line 1/2/3 → leave Active → copy the **one-time token** (never reuse one token across Pis).
5. **Deploy the common Python bundle** to every Pi (`relaylog.py`, `pi_offline_queue.py`, `pi_mes_delivery.py` — same files). Configure only that Pi’s `DEVICE_CODE` and unique `DEVICE_TOKEN` in `/etc/ikigai-mes/relaylog.env` (optional shared `MES_INSTANCE`). Do **not** hardcode MES IP or line in Python.
6. **Test:** one button press → Actual increments on the assigned Assembly Line; unplug network → press → reconnect → event delivers once; restart PC (`launcher.exe`) and Pi service → discovery resumes without reconfiguration; review `pi_offline_queue.py rejected` only (do not clear).

### Quick go-live checklist

1. MES reachable on LAN (`:3000`) with mDNS.
2. Each Pi registered in **Devices** with correct `lineCode` and unique token in its env file.
3. Device owner is the operator whose Management Boards should receive counts.
4. Smoke-test button + offline recovery per [RPI_OFFLINE_QUEUE.md](./RPI_OFFLINE_QUEUE.md).

---

## 15. Source map (for MES maintainers)

| Concern | File |
|---------|------|
| HTTP route | `src/app/api/devices/production-count/route.ts` |
| Validation | `src/lib/validation/device-production-count.schema.ts` |
| Auth + count logic, error codes | `src/lib/services/device-production-count.service.ts` |
| Tests (duplicates, codes, races) | `src/lib/services/device-production-count.service.test.ts`, `device-production-count.status.test.ts` |
| Device admin (UI) | `src/app/(protected)/devices/page.tsx`, `src/lib/services/device-admin.service.ts` |
| ACTIVE board | `src/lib/services/active-management-board.service.ts` |
| Slot from time | `src/lib/management-board/slot-time.ts` |
| Device seed (local demo) | `prisma/seeds/devices.ts` |
| Device seed (packaged) | `prisma/seeds/seed-device.ts`, launcher `data/pi-device-token.txt` |
| mDNS | `src/lib/mdns-advertise.ts`, `src/lib/mes-identity.ts` |
| Identity | `src/app/api/devices/identify/route.ts` |
| Simulator | `tools/pi-simulator/` |
