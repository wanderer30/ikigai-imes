import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProductionCountResult } from "@/lib/services/device-production-count.service";

/**
 * Mirrors apps/local/src/app/api/devices/production-count/route.ts status selection.
 * Keeps Pi contract: first accept 200, duplicate 409 with duplicate:true.
 */
function statusForProductionCountResult(result: ProductionCountResult): number {
  return result.duplicate ? 409 : 200;
}

describe("production-count HTTP status mapping", () => {
  it("returns 200 for a newly accepted event", () => {
    const result: ProductionCountResult = {
      success: true,
      eventId: "PI-LINE-01-1",
      acceptedQuantity: 1,
      slotLabel: "8:15-9:00",
      submissionId: "sub-1",
      newActualQty: 1,
      productionDayKey: "2026-09-19",
    };
    assert.equal(statusForProductionCountResult(result), 200);
  });

  it("returns 409 for duplicate:true without changing payload shape", () => {
    const result: ProductionCountResult = {
      success: true,
      duplicate: true,
      eventId: "PI-LINE-01-1",
      acceptedQuantity: 1,
      slotLabel: "8:15-9:00",
      submissionId: "sub-1",
      productionDayKey: "2026-09-19",
    };
    assert.equal(statusForProductionCountResult(result), 409);
    assert.equal(result.duplicate, true);
    assert.equal(result.success, true);
  });
});
