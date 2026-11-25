import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { ZodError, z } from "zod";
import { POST } from "@/app/api/devices/production-count/route";
import {
  DeviceAuthError,
  ProductionCountError,
  toProductionCountErrorResponse,
  type ProductionCountResult,
} from "@/lib/services/device-production-count.service";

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
      code: "DUPLICATE",
      eventId: "PI-LINE-01-1",
      acceptedQuantity: 1,
      slotLabel: "8:15-9:00",
      submissionId: "sub-1",
      productionDayKey: "2026-09-19",
    };
    assert.equal(statusForProductionCountResult(result), 409);
    assert.equal(result.duplicate, true);
    assert.equal(result.success, true);
    assert.equal(result.code, "DUPLICATE");
  });
});

describe("toProductionCountErrorResponse", () => {
  it("keeps status and adds a code for every service error", () => {
    const cases = [
      [new DeviceAuthError("Missing device authentication token", 401, "UNAUTHORIZED"), 401, "UNAUTHORIZED"],
      [new DeviceAuthError("Device is inactive", 403, "DEVICE_INACTIVE"), 403, "DEVICE_INACTIVE"],
      [new ProductionCountError("Invalid timestamp", 400, "INVALID_INPUT"), 400, "INVALID_INPUT"],
      [new ProductionCountError("historical", 409, "HISTORICAL_DAY"), 409, "HISTORICAL_DAY"],
      [new ProductionCountError("conflict", 409, "EVENT_ID_CONFLICT"), 409, "EVENT_ID_CONFLICT"],
      [new ProductionCountError("line", 409, "LINE_MISMATCH"), 409, "LINE_MISMATCH"],
      [new ProductionCountError("Board is no longer ACTIVE; refresh and retry", 409, "BOARD_NOT_ACTIVE"), 409, "BOARD_NOT_ACTIVE"],
      [new ProductionCountError("Management Board submission not found", 404, "BOARD_NOT_ACTIVE"), 404, "BOARD_NOT_ACTIVE"],
      [new ProductionCountError("missing field", 500, "INTERNAL_ERROR"), 500, "INTERNAL_ERROR"],
    ] as const;
    for (const [error, status, code] of cases) {
      const response = toProductionCountErrorResponse(error);
      assert.equal(response.status, status, error.message);
      assert.deepEqual(response.body, {
        success: false,
        error: error.message,
        code,
      });
    }
  });

  it("maps Zod validation errors to 400 INVALID_INPUT with joined messages", () => {
    let zodError: ZodError | null = null;
    try {
      z.object({ quantity: z.number().positive("quantity must be a positive integer") }).parse({
        quantity: -1,
      });
    } catch (error) {
      zodError = error as ZodError;
    }
    assert.ok(zodError);
    const response = toProductionCountErrorResponse(zodError);
    assert.equal(response.status, 400);
    assert.equal(response.body.code, "INVALID_INPUT");
    assert.equal(response.body.error, "quantity must be a positive integer");
  });

  it("maps unexpected errors to retryable 500 INTERNAL_ERROR without leaking details", () => {
    const unexpected = [
      new Error("connect ECONNREFUSED 127.0.0.1:3306"),
      new Prisma.PrismaClientKnownRequestError("Timed out fetching a new connection", {
        code: "P2024",
        clientVersion: "test",
      }),
      "string thrown",
    ];
    for (const error of unexpected) {
      const response = toProductionCountErrorResponse(error);
      assert.equal(response.status, 500);
      assert.deepEqual(response.body, {
        success: false,
        error: "Failed to record production count",
        code: "INTERNAL_ERROR",
      });
    }
  });
});

describe("POST /api/devices/production-count error bodies", () => {
  function post(body: unknown, headers: Record<string, string> = {}) {
    return POST(
      new Request("http://localhost/api/devices/production-count", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    );
  }

  it("returns 400 INVALID_INPUT for a payload that fails validation", async () => {
    const res = await post({ deviceCode: "PI-LINE-01", eventId: "e1", quantity: 0, timestamp: "x" });
    assert.equal(res.status, 400);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.success, false);
    assert.equal(body.code, "INVALID_INPUT");
    assert.equal(typeof body.error, "string");
  });

  it("returns 400 INVALID_INPUT for a malformed JSON body", async () => {
    for (const raw of ["{not json", "", '{"deviceCode":"PI-LINE-01",']) {
      const res = await POST(
        new Request("http://localhost/api/devices/production-count", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer pi-test-token",
          },
          body: raw,
        }),
      );
      assert.equal(res.status, 400, JSON.stringify(raw));
      assert.deepEqual(await res.json(), {
        success: false,
        error: "Request body must be valid JSON",
        code: "INVALID_INPUT",
      });
    }
  });

  it("returns 401 UNAUTHORIZED when the Bearer token is missing", async () => {
    const res = await post({
      deviceCode: "PI-LINE-01",
      eventId: "e1",
      quantity: 1,
      timestamp: "2026-09-19T08:30:00+08:00",
    });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), {
      success: false,
      error: "Missing device authentication token",
      code: "UNAUTHORIZED",
    });
  });
});
