/**
 * Live API checks for Pi alignment (auth, 409 duplicate, Manila day).
 * Requires Next on :3000 and seeded PI-LINE-01.
 *
 * dotenv -e .env.local -e .env -- tsx tools/pi-simulator/verify-pi-alignment.ts
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";

function loadDotEnv(filePath: string) {
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

const simDir = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv(path.join(simDir, ".env"));

const MES_URL = (process.env.MES_URL || "http://localhost:3000").replace(/\/$/, "");
const DEVICE_CODE = process.env.DEVICE_CODE || "PI-LINE-01";
const DEVICE_TOKEN = process.env.DEVICE_TOKEN || "pi-demo-token-change-me";

async function post(
  body: Record<string, unknown>,
  token: string | null,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${MES_URL}/api/devices/production-count`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const prisma = new PrismaClient();
  const device = await prisma.device.findUnique({
    where: { deviceCode: DEVICE_CODE },
    select: {
      deviceCode: true,
      isActive: true,
      ownerUserId: true,
      owner: { select: { username: true } },
    },
  });
  assert(device, `Device ${DEVICE_CODE} missing — run seed:devices`);
  assert(device.isActive, "Device should be active");
  console.log(
    `Device OK: ${device.deviceCode} owner=${device.owner.username} (${device.ownerUserId})`,
  );

  // Ensure ACTIVE board exists for owner
  const { ensureActiveManagementBoard } = await import(
    "../../src/lib/services/active-management-board.service"
  );
  const board = await ensureActiveManagementBoard(device.ownerUserId);
  assert(board.lifecycleStatus === "ACTIVE", "Board must be ACTIVE");
  console.log(`ACTIVE board OK: ${board.id} day=${board.productionDayKey}`);

  const nowManilaIso = new Date().toLocaleString("sv-SE", {
    timeZone: "Asia/Manila",
  }).replace(" ", "T") + "+08:00";
  // Prefer a stable current-day timestamp
  const dayKey = getProductionDayKey();
  const [y, m, d] = dayKey.split("-").map(Number);
  const timestamp = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T10:15:00+08:00`;

  const baseBody = {
    deviceCode: DEVICE_CODE,
    quantity: 1,
    timestamp,
  };

  // 1 missing token
  {
    const r = await post({ ...baseBody, eventId: `align-miss-${Date.now()}` }, null);
    assert(r.status === 401, `missing token expected 401 got ${r.status}`);
    console.log("OK missing token → 401");
  }

  // 2 empty bearer
  {
    const r = await post({ ...baseBody, eventId: `align-empty-${Date.now()}` }, "");
    assert(r.status === 401, `empty token expected 401 got ${r.status}`);
    console.log("OK empty token → 401");
  }

  // 3 bad token
  {
    const r = await post(
      { ...baseBody, eventId: `align-bad-${Date.now()}` },
      "wrong-token",
    );
    assert(r.status === 401, `bad token expected 401 got ${r.status}`);
    console.log("OK bad token → 401");
  }

  // 4 first accept 200
  const eventId = `align-dup-${Date.now()}`;
  const first = await post({ ...baseBody, eventId }, DEVICE_TOKEN);
  assert(first.status === 200, `first accept expected 200 got ${first.status}`);
  assert(first.json.success === true, "first success");
  assert(first.json.duplicate !== true, "first not duplicate");
  assert(
    first.json.productionDayKey === dayKey,
    `day key expected ${dayKey} got ${first.json.productionDayKey}`,
  );
  assert(first.json.slotLabel === "10:00-10:30", `slot ${first.json.slotLabel}`);
  const actualAfterFirst = Number(first.json.newActualQty);
  console.log(
    `OK first accept → 200 day=${first.json.productionDayKey} slot=${first.json.slotLabel} actual=${actualAfterFirst}`,
  );

  // 5 duplicate 409
  const dup = await post({ ...baseBody, eventId }, DEVICE_TOKEN);
  assert(dup.status === 409, `duplicate expected 409 got ${dup.status}`);
  assert(dup.json.duplicate === true, "duplicate flag");
  assert(dup.json.success === true, "duplicate success true");
  console.log("OK duplicate → 409 duplicate:true");

  // 6 actual unchanged
  const label = `${first.json.slotLabel} — Actual Quantity`;
  const row = await prisma.submissionValue.findFirst({
    where: {
      submissionId: String(first.json.submissionId),
      field: { label },
    },
    select: { value: true },
  });
  assert(row, "actual value row missing");
  assert(
    Number(row.value) === actualAfterFirst,
    `actual should stay ${actualAfterFirst} got ${row.value}`,
  );
  console.log("OK duplicate did not increment Actual");

  // 7 +08:00 day mapping smoke (same day key as Manila)
  console.log(`OK timestamp used ${timestamp} (Manila); now sample ${nowManilaIso}`);

  // 8 counter events exist for dashboard feed
  const events = await prisma.productionCountEvent.count({
    where: { device: { deviceCode: DEVICE_CODE } },
  });
  assert(events > 0, "ProductionCountEvent rows expected");
  console.log(`OK ProductionCountEvent count=${events}`);

  await prisma.$disconnect();
  console.log("All live alignment checks passed.");
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
