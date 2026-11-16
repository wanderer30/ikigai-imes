import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AvailableLine } from "@/lib/assembly/shared-records";
import type { PcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { referenceLineOptions, referenceTotalsView } from "./PcrSourcePanel";

const today: AvailableLine[] = [
  { lineKey: "1", hasBoard: true, sources: ["pmb"] },
  { lineKey: null, hasBoard: true, sources: ["pmb"] },
];

describe("referenceLineOptions", () => {
  it("adds the saved source line when it is not available today", () => {
    const options = referenceLineOptions(today, "3");
    assert.deepEqual(
      options.map((l) => l.lineKey),
      ["1", null, "3"],
    );
  });

  it("does not duplicate a saved line that is still available, including the default line", () => {
    assert.equal(referenceLineOptions(today, "1").length, 2);
    assert.equal(referenceLineOptions(today, null).length, 2);
  });

  it("adds nothing when the source line was not recorded", () => {
    assert.equal(referenceLineOptions(today, undefined), today);
  });
});

describe("referenceTotalsView", () => {
  const prefill = {} as PcrLinePrefill;

  it("shows loading while there is no data and no error", () => {
    assert.equal(referenceTotalsView(null, false), "loading");
  });

  it("shows the error state instead of loading after a failed request", () => {
    assert.equal(referenceTotalsView(null, true), "error");
  });

  it("shows the totals whenever data exists", () => {
    assert.equal(referenceTotalsView(prefill, false), "ready");
    assert.equal(referenceTotalsView(prefill, true), "ready");
  });
});
