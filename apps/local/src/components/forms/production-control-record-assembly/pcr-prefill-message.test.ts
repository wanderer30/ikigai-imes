import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { prefillBannerMessage } from "./pcr-prefill-message";

const source = (boardId: string | null): PcrLinePrefill["source"] => ({
  lineKey: "2",
  productionDayKey: "2026-10-02",
  boardId,
  boardUpdatedAt: null,
});
const zero = { shift1Completed: 0, shift1Defect: 0, shift2Completed: 0, shift2Defect: 0 };

describe("prefillBannerMessage", () => {
  it("explains a device-only line without a PMB", () => {
    const message = prefillBannerMessage(
      { prefill: null, source: source(null) },
      { lineKey: "2", hasBoard: false, sources: ["device"] },
    );
    assert.equal(message.kind, "warn");
    assert.match(message.text, /production counter but no PMB yet/);
  });

  it("explains a line without a PMB", () => {
    const message = prefillBannerMessage({ prefill: null, source: source(null) }, undefined);
    assert.equal(message.kind, "warn");
    assert.match(message.text, /No PMB for Assembly Line 2 yet/);
  });

  it("does not claim a prefill when the PMB has no counts", () => {
    const message = prefillBannerMessage({ prefill: zero, source: source("b1") }, undefined);
    assert.equal(message.kind, "warn");
    assert.match(message.text, /no production or defect counts yet/);
  });

  it("reports a real prefill", () => {
    const message = prefillBannerMessage(
      { prefill: { ...zero, shift1Completed: 40 }, source: source("b1") },
      undefined,
    );
    assert.equal(message.kind, "info");
    assert.match(message.text, /prefilled from PMB · Assembly Line 2/);
  });
});
