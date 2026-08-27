import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeCallbackUrl } from "./safe-callback-url";

describe("safeCallbackUrl", () => {
  it("defaults to /dashboard", () => {
    assert.equal(safeCallbackUrl(null), "/dashboard");
    assert.equal(safeCallbackUrl(undefined), "/dashboard");
    assert.equal(safeCallbackUrl(""), "/dashboard");
  });

  it("allows relative same-origin paths", () => {
    assert.equal(safeCallbackUrl("/records"), "/records");
    assert.equal(safeCallbackUrl("/forms/abc/fill?x=1"), "/forms/abc/fill?x=1");
  });

  it("blocks open redirects", () => {
    assert.equal(safeCallbackUrl("https://evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("//evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("/\\evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("javascript:alert(1)"), "/dashboard");
  });
});
