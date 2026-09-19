/**
 * One-off verification of dashboard counter / form activity split.
 * Run: dotenv -e .env.local -e .env -- tsx tools/pi-simulator/verify-dashboard-split.ts
 */
import { getAdminDashboardStats } from "../../src/lib/services/dashboard.service";

async function main() {
  const stats = await getAdminDashboardStats();
  const summary = {
    plannedQty: stats.plannedQty,
    actualQty: stats.actualQty,
    defectiveQty: stats.defectiveQty,
    counters: stats.productionCounters.map((c) => ({
      code: c.deviceCode,
      status: c.statusKind,
      actual: c.actualQty,
      lastSeen: c.lastSeenAt,
    })),
    counterActivity: stats.counterActivity.slice(0, 5).map((e) => ({
      code: e.deviceCode,
      qty: e.acceptedQuantity,
      at: e.timestamp,
      slot: e.slotLabel,
    })),
    formActivitySample: stats.formActivity.slice(0, 5).map((a) => ({
      user: a.userName,
      message: a.message,
    })),
    formHasDeviceCount: stats.formActivity.some((a) =>
      /production count/i.test(a.message),
    ),
    hasConnectedWording: JSON.stringify(stats).includes("Connected"),
  };
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
