import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeCallbackUrl } from "../utils/safe-callback-url";

describe("safeCallbackUrl (local re-export)", () => {
  it("blocks protocol-relative URLs", () => {
    assert.equal(safeCallbackUrl("//phish.test/x"), "/dashboard");
  });
});
