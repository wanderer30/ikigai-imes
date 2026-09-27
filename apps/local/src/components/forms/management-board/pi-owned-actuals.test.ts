import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SHIFT_1_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import {
  havePiOwnedActualsChanged,
  hydrateManagementBoardValues,
} from "@/components/forms/management-board/useManagementBoard";

function actualLabel(slot: string) {
  return getSlotFieldLabel(slot, "Actual Quantity");
}

describe("havePiOwnedActualsChanged", () => {
  it("is false when snapshot actuals match the current form", () => {
    const slot = SHIFT_1_SLOTS[0]!;
    const byLabel = { [actualLabel(slot)]: "7" };
    const current = hydrateManagementBoardValues(byLabel);
    assert.equal(havePiOwnedActualsChanged(current, byLabel), false);
  });

  it("is true when snapshot Actual Quantity differs even if other labels are unchanged", () => {
    const slot = SHIFT_1_SLOTS[0]!;
    const current = hydrateManagementBoardValues({
      [actualLabel(slot)]: "7",
      [getSlotFieldLabel(slot, "Plan Quantity")]: "100",
    });
    const incoming = {
      [actualLabel(slot)]: "8",
      [getSlotFieldLabel(slot, "Plan Quantity")]: "100",
    };
    assert.equal(havePiOwnedActualsChanged(current, incoming), true);
  });

  it("ignores Plan Quantity-only changes", () => {
    const slot = SHIFT_1_SLOTS[0]!;
    const current = hydrateManagementBoardValues({
      [actualLabel(slot)]: "7",
      [getSlotFieldLabel(slot, "Plan Quantity")]: "100",
    });
    const incoming = {
      [actualLabel(slot)]: "7",
      [getSlotFieldLabel(slot, "Plan Quantity")]: "250",
    };
    assert.equal(havePiOwnedActualsChanged(current, incoming), false);
  });
});
