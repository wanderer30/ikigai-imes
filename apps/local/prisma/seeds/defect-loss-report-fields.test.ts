import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FieldType } from "@prisma/client";
import {
  DLR_V2_FIELD_LABELS,
  DLR_V2_MARKER_FIELD,
  HEADER_FIELD_LABELS,
} from "../../src/lib/constants/defect-loss-report";
import {
  buildDefectLossReportV1Fields,
  buildDefectLossReportV2Fields,
} from "./defect-loss-report-fields";

describe("DLR v2 seed field list", () => {
  const v1 = buildDefectLossReportV1Fields();
  const v2 = buildDefectLossReportV2Fields();

  it("keeps every v1 field in the same order with the same rules", () => {
    const v2WithoutCapture = v2.filter(
      (f) => f.label !== DLR_V2_FIELD_LABELS.reportedAt && f.label !== DLR_V2_FIELD_LABELS.pmbSlot,
    );
    assert.deepEqual(v2WithoutCapture, v1);
  });

  it("adds Reported At and PMB Slot right after the header", () => {
    const shiftIndex = v2.findIndex((f) => f.label === HEADER_FIELD_LABELS.shift);
    assert.equal(v2[shiftIndex + 1]?.label, DLR_V2_FIELD_LABELS.reportedAt);
    assert.equal(v2[shiftIndex + 2]?.label, DLR_V2_FIELD_LABELS.pmbSlot);
    for (const label of [DLR_V2_FIELD_LABELS.reportedAt, DLR_V2_FIELD_LABELS.pmbSlot]) {
      const field = v2.find((f) => f.label === label)!;
      assert.equal(field.fieldType, FieldType.TEXT);
    }
  });

  it("carries the v2 marker field and no duplicate labels", () => {
    assert.ok(v2.some((f) => f.label === DLR_V2_MARKER_FIELD));
    assert.equal(new Set(v2.map((f) => f.label)).size, v2.length);
    assert.equal(v2.length, v1.length + 2);
  });
});
