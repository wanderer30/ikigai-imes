import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPcrDraftForDay, withoutShiftTotals } from "./pcr-draft";

describe("PCR draft restore", () => {
  it("restores only drafts started on the current production day", () => {
    assert.equal(isPcrDraftForDay({ productionDate: "2026-10-02" }, "2026-10-02"), true);
    assert.equal(isPcrDraftForDay({ productionDate: "2026-10-01" }, "2026-10-02"), false);
    assert.equal(isPcrDraftForDay({ productionDate: "" }, "2026-10-02"), false);
    assert.equal(isPcrDraftForDay({}, "2026-10-02"), false);
  });

  it("clears shift totals but keeps the rest of each shift row", () => {
    const rows = withoutShiftTotals([
      { completedQuantity: 40 as number | "", defectQuantity: 2 as number | "", lineNurse: "Ana" },
      { completedQuantity: "" as number | "", defectQuantity: 1 as number | "", lineNurse: "" },
    ]);
    assert.deepEqual(rows, [
      { completedQuantity: "", defectQuantity: "", lineNurse: "Ana" },
      { completedQuantity: "", defectQuantity: "", lineNurse: "" },
    ]);
  });
});
