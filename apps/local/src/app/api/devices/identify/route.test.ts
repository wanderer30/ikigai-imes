import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET } from "@/app/api/devices/identify/route";
import { isUnauthenticatedPublicPath } from "@/lib/auth.config";

describe("GET /api/devices/identify", () => {
  it("is on the unauthenticated /api/devices allowlist", () => {
    assert.equal(isUnauthenticatedPublicPath("/api/devices/identify"), true);
    assert.equal(isUnauthenticatedPublicPath("/api/devices/production-count"), true);
    assert.equal(isUnauthenticatedPublicPath("/dashboard"), false);
  });

  it("returns only product and instance", async () => {
    const previous = process.env.MES_INSTANCE;
    process.env.MES_INSTANCE = "test-line-a";
    try {
      const res = GET();
      assert.equal(res.status, 200);
      const body = (await res.json()) as Record<string, unknown>;
      assert.deepEqual(Object.keys(body).sort(), ["instance", "product"]);
      assert.equal(body.product, "ikigai-mes");
      assert.equal(body.instance, "test-line-a");
      const blob = JSON.stringify(body);
      assert.equal(blob.toLowerCase().includes("token"), false);
      assert.equal(blob.toLowerCase().includes("password"), false);
      assert.equal(blob.toLowerCase().includes("secret"), false);
      assert.equal(blob.toLowerCase().includes("database"), false);
    } finally {
      if (previous === undefined) delete process.env.MES_INSTANCE;
      else process.env.MES_INSTANCE = previous;
    }
  });
});
