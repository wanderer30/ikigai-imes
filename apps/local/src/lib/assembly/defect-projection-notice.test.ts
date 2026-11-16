import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defectProjectionNotice, dlrCutoverNotice } from "./defect-projection-notice";

describe("dlrCutoverNotice", () => {
  it("is shown only before the cutover day", () => {
    assert.match(dlrCutoverNotice("2026-10-01", "2026-10-02") ?? "", /from production day 2026-10-02/);
    assert.equal(dlrCutoverNotice("2026-10-02", "2026-10-02"), null);
    assert.equal(dlrCutoverNotice("2026-10-03", "2026-10-02"), null);
    assert.equal(dlrCutoverNotice("2026-10-01", null), null);
    assert.equal(dlrCutoverNotice("2026-10-14", "2026-10-15"), null);
  });
});

describe("defectProjectionNotice", () => {
  it("explains a missing board", () => {
    const text = defectProjectionNotice("no-board", { lineKey: "2", productionDayKey: "2026-10-02" });
    assert.match(text ?? "", /no Production Management Board for Line 2 on 2026-10-02/);
    assert.match(text ?? "", /not counted/);
  });

  it("explains a legacy board with manual Defective Qty", () => {
    const text = defectProjectionNotice("legacy", { lineKey: null });
    assert.match(text ?? "", /Default line/);
    assert.match(text ?? "", /manual Defective Qty/);
  });

  it("stays silent when the report is counted or nothing was projected", () => {
    for (const state of ["derived", "applied", "unchanged", "not-projected"] as const) {
      assert.equal(defectProjectionNotice(state, { lineKey: "1" }), null);
    }
  });
});
