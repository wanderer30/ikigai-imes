#!/usr/bin/env node
/**
 * Raspberry Pi production-count simulator for MES local development.
 *
 * Usage:
 *   npx tsx tools/pi-simulator/simulate-production.ts 10 1
 *   npx tsx tools/pi-simulator/simulate-production.ts --continuous 1
 *
 * Env (or tools/pi-simulator/.env):
 *   MES_URL, DEVICE_CODE, DEVICE_TOKEN, INTERVAL_MS
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function loadDotEnv(filePath: string) {
  if (!existsSync(filePath)) return;
  const text = readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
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
const DEFAULT_INTERVAL_MS = Number(process.env.INTERVAL_MS || "1000");

function usage() {
  console.log(`Usage:
  simulate-production.ts <count> [intervalSeconds]
  simulate-production.ts --continuous [intervalSeconds]

Examples:
  simulate-production.ts 100 1
  simulate-production.ts --continuous 1
`);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendCount(eventId: string, quantity: number) {
  const body = {
    deviceCode: DEVICE_CODE,
    quantity,
    eventId,
    timestamp: new Date().toISOString(),
  };

  const res = await fetch(`${MES_URL}/api/devices/production-count`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEVICE_TOKEN}`,
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    // keep text
  }

  return { status: res.status, ok: res.ok, body: json };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    usage();
    process.exit(args.length === 0 ? 1 : 0);
  }

  const continuous = args[0] === "--continuous" || args[0] === "-c";
  const count = continuous ? Number.POSITIVE_INFINITY : Number(args[0]);
  const intervalSec = Number(
    continuous ? args[1] ?? DEFAULT_INTERVAL_MS / 1000 : args[1] ?? DEFAULT_INTERVAL_MS / 1000,
  );
  const intervalMs = Math.max(0, Math.round(intervalSec * 1000));

  if (!continuous && (!Number.isFinite(count) || count < 1)) {
    console.error("count must be a positive integer");
    usage();
    process.exit(1);
  }

  console.log("=== MES Raspberry Pi Simulator ===");
  console.log(`MES URL:     ${MES_URL}`);
  console.log(`Device:      ${DEVICE_CODE}`);
  console.log(`Mode:        ${continuous ? "continuous" : `${count} counts`}`);
  console.log(`Interval:    ${intervalMs} ms`);
  console.log(`Endpoint:    POST /api/devices/production-count`);
  console.log("=================================");

  let seq = 1;
  let sent = 0;
  const started = Date.now();

  while (sent < count) {
    const eventId = `${DEVICE_CODE}-${String(seq).padStart(6, "0")}-${started}`;
    process.stdout.write(`[${seq}] sending quantity=1 eventId=${eventId} ... `);
    try {
      const result = await sendCount(eventId, 1);
      console.log(`HTTP ${result.status}`, JSON.stringify(result.body));
      if (!result.ok) {
        console.error("Request failed — stopping.");
        process.exit(1);
      }
    } catch (error) {
      console.error("\nNetwork error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
    seq += 1;
    sent += 1;
    if (sent < count && intervalMs > 0) await sleep(intervalMs);
  }

  console.log("Done.");
}

main();
