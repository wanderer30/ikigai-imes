import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST } from "@/app/api/devices/heartbeat/route";
import { isUnauthenticatedPublicPath } from "@/lib/auth.config";

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/devices/heartbeat", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/devices/heartbeat", () => {
  it("is on the unauthenticated /api/devices allowlist (Bearer device auth)", () => {
    assert.equal(isUnauthenticatedPublicPath("/api/devices/heartbeat"), true);
  });

  it("returns 400 INVALID_INPUT when deviceCode is missing", async () => {
    const res = await post({});
    assert.equal(res.status, 400);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.success, false);
    assert.equal(body.code, "INVALID_INPUT");
  });

  it("returns 401 UNAUTHORIZED when the Bearer token is missing", async () => {
    const res = await post({ deviceCode: "PI-LINE-01" });
    assert.equal(res.status, 401);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.success, false);
    assert.equal(body.code, "UNAUTHORIZED");
    const blob = JSON.stringify(body).toLowerCase();
    assert.equal(blob.includes("hash"), false);
    assert.equal(blob.includes("bcrypt"), false);
  });
});
