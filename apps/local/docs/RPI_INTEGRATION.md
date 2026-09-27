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
- Missing / empty Authorization → **401** `"Missing device authentication token"`.
- Unknown `deviceCode` → **401** `"Unknown device"`.
- Wrong token → **401** `"Invalid device credentials"`.
- Device exists but `isActive = false` → **403** `"Device is inactive"`.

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
| `lineCode` | Optional; if set, board `Line No.` must match when present |
| `isActive` | Must be `true` |

### Demo device (dev / simulator only)

Seeded by `pnpm --filter @mes/local seed:devices` (`prisma/seeds/devices.ts`):

| Setting | Demo value |
|---------|------------|
| `deviceCode` | `PI-LINE-01` |
| Plaintext token | `pi-demo-token-change-me` |
| Owner | `admin` user (or first user) |
| `lineCode` | `null` |

**Rotate this token before any shared or production use.**

### Packaged client (first launch)

The launcher writes a **per-install** plaintext token to `data/pi-device-token.txt` (NTFS ACL restricted; not logged; not passed into the Next.js process). `seed-devices.cjs` bcrypt-hashes that token into `Device.tokenHash` for `PI-LINE-01` owned by `admin`. Copy the file contents onto the Pi as the Bearer token. SQLite never stores plaintext. Re-launch reuses the same file and does **not** rotate `tokenHash`.

To add a real extra device: insert/upsert a `Device` with a unique `deviceCode`, bcrypt-hash of a long random token (cost factor 12 in seed), `ownerUserId` of the operator who owns that line’s Management Board, optional `lineCode`, `isActive: true`. Give the Pi only `deviceCode` + plaintext token + MES base URL.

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

Validation failures → **400** with `{ "success": false, "error": "<zod messages>" }`.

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

HTTP **409**, body includes `"success": true` and `"duplicate": true`. Actual Qty is **not** incremented again. The Pi treats **409** as “already processed.”

---

## 6. `timestamp`

- Send an ISO-8601 datetime string **with offset** (preferred), e.g. `2026-09-19T08:30:00+08:00`, or UTC `…Z`.
- MES parses with `new Date(timestamp)`. Invalid → **400** `"Invalid timestamp"`.
- Production day and slot mapping always use **Asia/Manila** wall-clock (06:00 Manila day boundary), independent of the MES host OS timezone.
- Prefer the detection time, not “time of successful HTTP response.”
- Keep Pi clock reasonably synced (NTP). Large clock skew can map to the wrong slot or day.

### Current-day only

If the event’s production day ≠ the **current** ACTIVE production day on the MES server → **409** (historical days cannot receive device counts). Do not backfill yesterday via this API.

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
  "eventId": "PI-LINE-01-000001-1789529276449",
  "acceptedQuantity": 1,
  "slotLabel": "10:00-10:30",
  "submissionId": "cmu3h3gkr0001lp6wjzutfhu0",
  "productionDayKey": "2026-09-16"
}
```

Note: duplicates omit `newActualQty`. Treat **200** (new) and **409** + `duplicate: true` as delivered for the Pi’s retry logic.

What MES does on accept: increments the ACTIVE Management Board field `{slotLabel} — Actual Quantity` and recalculates Difference / running sums. The Pi does **not** choose Plan, Defect, or slot labels.

---

## 8. Error responses

| HTTP | When (from implementation) |
|------|----------------------------|
| **400** | Zod validation; or `"Invalid timestamp"` |
| **401** | Missing Bearer; unknown device; bad token |
| **403** | Device inactive |
| **404** | ACTIVE board submission missing mid-flight (rare) |
| **409** | Duplicate `eventId` (`duplicate: true`); or event not for current production day; line mismatch; board no longer ACTIVE; wrong form type |
| **500** | Missing expected form field; unknown slot; unhandled server error |

Error body shape:

```json
{
  "success": false,
  "error": "human-readable message"
}
```

---

## 9. Retry behavior (recommended on the Pi)

| Situation | Action |
|-----------|--------|
| Timeout / connection error / **5xx** | Retry **same** JSON + same `eventId` (exponential backoff) |
| **200** (new accept) | Count as delivered; do not resend with a new `eventId` |
| **409** with `"duplicate": true` | Already processed; do not resend with a new `eventId` |
| **400** | Fix payload; do not blind-retry |
| **401** / **403** | Fix credentials / ask MES admin; do not hammer |
| **409** without duplicate (day / line / ACTIVE) | Fix clock, day, or MES line config; usually do not auto-retry forever |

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

## 14. MES checklist before going live on a line

1. MES server reachable on LAN (`:3000`).
2. Device seeded/registered; Pi has `deviceCode` + token, plus mDNS (`MES_INSTANCE`) or a `MES_URL` override.
3. Device `ownerUserId` is the operator whose ACTIVE Management Board should receive counts.
4. Optional: set matching `lineCode` / board Line No.
5. Smoke-test with curl/Python or `apps/local/tools/pi-simulator/`.

---

## 15. Source map (for MES maintainers)

| Concern | File |
|---------|------|
| HTTP route | `src/app/api/devices/production-count/route.ts` |
| Validation | `src/lib/validation/device-production-count.schema.ts` |
| Auth + count logic | `src/lib/services/device-production-count.service.ts` |
| ACTIVE board | `src/lib/services/active-management-board.service.ts` |
| Slot from time | `src/lib/management-board/slot-time.ts` |
| Device seed (local demo) | `prisma/seeds/devices.ts` |
| Device seed (packaged) | `prisma/seeds/seed-device.ts`, launcher `data/pi-device-token.txt` |
| mDNS | `src/lib/mdns-advertise.ts`, `src/lib/mes-identity.ts` |
| Identity | `src/app/api/devices/identify/route.ts` |
| Simulator | `tools/pi-simulator/` |
