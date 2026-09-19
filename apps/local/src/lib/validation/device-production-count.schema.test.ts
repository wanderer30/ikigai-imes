import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { productionCountBodySchema } from "../validation/device-production-count.schema";

describe("productionCountBodySchema", () => {
  it("accepts a valid payload", () => {
    const parsed = productionCountBodySchema.parse({
      deviceCode: "PI-LINE-01",
      quantity: 1,
      eventId: "PI-LINE-01-000001",
      timestamp: "2026-09-16T07:30:00.000Z",
    });
    assert.equal(parsed.quantity, 1);
  });

  it("rejects non-positive quantity", () => {
    assert.throws(() =>
      productionCountBodySchema.parse({
        deviceCode: "PI-LINE-01",
        quantity: 0,
        eventId: "e1",
        timestamp: "2026-09-16T07:30:00.000Z",
      }),
    );
  });

  it("rejects missing deviceCode", () => {
    assert.throws(() =>
      productionCountBodySchema.parse({
        deviceCode: "",
        quantity: 1,
        eventId: "e1",
        timestamp: "2026-09-16T07:30:00.000Z",
      }),
    );
  });

  it("rejects quantity above max", () => {
    assert.throws(() =>
      productionCountBodySchema.parse({
        deviceCode: "PI-LINE-01",
        quantity: 1001,
        eventId: "e1",
        timestamp: "2026-09-16T07:30:00.000Z",
      }),
    );
  });
});
