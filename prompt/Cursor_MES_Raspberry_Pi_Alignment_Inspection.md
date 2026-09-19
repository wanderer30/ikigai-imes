# Cursor Prompt — Align MES with Raspberry Pi Production Counter

We need to finalize and align the MES system with the Raspberry Pi production-counter implementation.

IMPORTANT:
Do NOT redesign the existing Production Management Board UI or workflow.
Do NOT create a separate "Completed" quantity/counter.
The existing Management Board "Actual Quantity" remains the production count field.

The Raspberry Pi developer's current code is already written and the Raspberry Pi is currently in transit, so we should adapt the MES/backend to this exact API contract rather than requiring changes on the Raspberry Pi.

## Raspberry Pi Configuration

```python
MES_URL = "http://192.168.1.100:3000"
DEVICE_CODE = "PI-LINE-01"
DEVICE_TOKEN = ""

API_ENDPOINT = f"{MES_URL}/api/devices/production-count"
```

Request headers:

```text
Content-Type: application/json
```

If `DEVICE_TOKEN` is non-empty, the Pi sends:

```text
Authorization: Bearer <DEVICE_TOKEN>
```

## Request Payload

```json
{
  "deviceCode": "PI-LINE-01",
  "eventId": "PI-LINE-01-<UUID>",
  "quantity": 1,
  "timestamp": "2026-09-19T08:30:00+08:00"
}
```

The Pi generates a unique `eventId` using UUID.

The same `eventId` is reused for all retries of the same physical production event.

The Pi considers:
- HTTP 2xx = success
- HTTP 409 = duplicate event; the event may already have been processed
- HTTP 401 = unauthorized
- HTTP 403 = forbidden
- timeout/connection errors = retry
- other HTTP errors = retry up to 3 times

Timezone: `Asia/Manila`

Production day:
- 06:00 AM Philippine Time is the production-day boundary.
- Before 06:00 AM belongs to the previous production day.

## Current MES Design That Must Be Preserved

1. There is one active Management Board for the current production day per user/device-owner in the current v1 design.

2. Management Board has:
   - `productionDayKey`
   - `lifecycleStatus: ACTIVE | ARCHIVED`

   Existing `reviewStatus` must remain separate and must NOT be used as archive status.

3. The existing Management Board `Actual Quantity` field is the same field used by:
   - manual operator updates
   - Raspberry Pi production counts

   Do NOT create a second Actual/Completed quantity.

4. Raspberry Pi production events must update the ACTIVE Management Board only.

5. Historical/ARCHIVED Management Boards must never receive new Raspberry Pi production counts.

6. Pi events must be idempotent using `eventId`. The same `eventId` must never increment Actual Quantity more than once.

7. Production count processing must be safe against concurrent requests.

8. The Pi must not access MySQL/SQLite directly. It communicates only through the MES API.

9. Existing lazy Management Board rollover should remain:
   - determine current `productionDayKey`
   - archive an old ACTIVE Management Board if its production day is no longer current
   - find/create the current ACTIVE Management Board
   - process the production count against that ACTIVE board

10. Manual Assembly editing must continue to work against the same ACTIVE Management Board.

11. Historical editing through Records must NOT:
   - reactivate an archived Management Board
   - create a new current Management Board
   - redirect Raspberry Pi counting to a historical board

12. Dashboard already has:
   - Production Counters
   - Recent Counter Activity
   - Recent Form Updates

   Raspberry Pi events should appear in Recent Counter Activity.
   Normal user/form changes should remain in Recent Form Updates.

# TASK — INSPECT FIRST, DO NOT MODIFY

First, inspect the existing codebase and identify the CURRENT implementation of:

A. `POST /api/devices/production-count`

B. Device authentication/authorization

C. Device model/schema and how `PI-LINE-01` is associated with a user

D. `ProductionCountEvent` model/schema

E. Management Board model/storage

F. Actual Quantity field name/storage

G. `productionDayKey` calculation and the 06:00 `Asia/Manila` boundary

H. `ensureActiveManagementBoard()`

I. Existing idempotency handling for `eventId`

J. Dashboard Production Counter and Recent Counter Activity implementation

K. Any current device registration/setup mechanism

## Required Analysis Output

Do NOT modify anything yet.

Report:

1. Exact API route currently implemented
2. Exact HTTP methods
3. Exact authentication requirements
4. Exact required request fields
5. Exact success response
6. Exact duplicate/409 response
7. Exact 401/403 behavior
8. Exact database records written by a successful Pi event
9. Exact Management Board Actual Quantity field being incremented
10. How the Pi device is mapped to the correct Management Board/user
11. Whether the current implementation matches the Raspberry Pi code above
12. Any mismatches that must be fixed

## Timestamp Verification

Pay particular attention to timestamp values sent by the Raspberry Pi, such as:

```text
2026-09-19T08:30:00+08:00
```

The backend must correctly interpret this as Philippine Time and apply the existing 06:00 production-day boundary.

Do not assume the timestamp is UTC.

Do not assume the authentication mechanism.

Inspect the actual source code.

## Implementation Proposal

After the analysis, if there are mismatches:

- Propose the smallest possible code changes needed to make the MES accept the Raspberry Pi code exactly as written.
- Do not redesign the API unless absolutely necessary.
- Do not modify the Raspberry Pi code.
- Do not create a new production quantity concept.
- Do not redesign the Management Board.
- Do not modify the UI unless it is necessary for the API integration.
- Preserve existing idempotency and concurrency protections.
- Preserve historical/archived behavior.
- Preserve the existing dashboard split between counter activity and form updates.

IMPORTANT:

Do not implement any changes yet.

Wait for my approval after presenting the analysis and proposed changes.
