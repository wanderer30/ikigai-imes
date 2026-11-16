import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHIFT_1_SLOTS, SHIFT_2_SLOTS, getSlotFieldLabel } from "@/lib/constants/management-board";
import { pcrProductionSummaryFromPrefill, pcrShiftGoodQuantities } from "@/lib/assembly/pcr-production-summary";
import { shiftPrefillFromBoardValues } from "./pcr-assembly-prefill.service";

function cell(slot: string, field: "Actual Sum" | "Defective Qty", value: string) {
  return { value, field: { label: getSlotFieldLabel(slot, field) } };
}

describe("shiftPrefillFromBoardValues", () => {
  it("reads one board's Actual Sum and Defective Qty without inventing missing slots", () => {
    const prefill = shiftPrefillFromBoardValues([
      cell(SHIFT_1_SLOTS[0]!, "Actual Sum", "40"),
      cell(SHIFT_1_SLOTS[2]!, "Actual Sum", "100"),
      cell(SHIFT_1_SLOTS[0]!, "Defective Qty", "3"),
      cell(SHIFT_1_SLOTS[1]!, "Defective Qty", "2"),
      cell(SHIFT_2_SLOTS[0]!, "Actual Sum", "80"),
      cell(SHIFT_2_SLOTS[0]!, "Defective Qty", "5"),
    ]);
    assert.deepEqual(prefill, {
      shift1Completed: 100,
      shift1Defect: 5,
      shift2Completed: 80,
      shift2Defect: 5,
    });
    assert.deepEqual(pcrShiftGoodQuantities(prefill), {
      shift1Good: 95,
      shift2Good: 75,
    });
    assert.equal(pcrProductionSummaryFromPrefill(prefill)!.totalCompletedQuantity, 170);
  });

  it("does not mix another assembly line's quantities into the selected line", () => {
    const line1Values = [
      cell(SHIFT_1_SLOTS[0]!, "Actual Sum", "120"),
      cell(SHIFT_1_SLOTS[0]!, "Defective Qty", "8"),
      cell(SHIFT_2_SLOTS[0]!, "Actual Sum", "60"),
      cell(SHIFT_2_SLOTS[0]!, "Defective Qty", "4"),
    ];
    const line2Values = [
      cell(SHIFT_1_SLOTS[0]!, "Actual Sum", "500"),
      cell(SHIFT_1_SLOTS[0]!, "Defective Qty", "1"),
      cell(SHIFT_2_SLOTS[0]!, "Actual Sum", "400"),
      cell(SHIFT_2_SLOTS[0]!, "Defective Qty", "2"),
    ];

    const line1 = shiftPrefillFromBoardValues(line1Values);
    const line2 = shiftPrefillFromBoardValues(line2Values);
    const good1 = pcrShiftGoodQuantities(line1);
    const good2 = pcrShiftGoodQuantities(line2);

    assert.deepEqual(good1, { shift1Good: 112, shift2Good: 56 });
    assert.deepEqual(good2, { shift1Good: 499, shift2Good: 398 });
    assert.equal(pcrProductionSummaryFromPrefill(line1)!.totalCompletedQuantity, 168);
    assert.equal(pcrProductionSummaryFromPrefill(line2)!.totalCompletedQuantity, 897);
    // Selecting line 1 must not include line 2's 897 good units.
    assert.notEqual(
      pcrProductionSummaryFromPrefill(line1)!.totalCompletedQuantity,
      pcrProductionSummaryFromPrefill(line1)!.totalCompletedQuantity +
        pcrProductionSummaryFromPrefill(line2)!.totalCompletedQuantity,
    );
  });
});
