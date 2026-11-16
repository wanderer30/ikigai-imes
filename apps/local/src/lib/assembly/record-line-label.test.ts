import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recordLineLabel } from "@/lib/assembly/record-line-label";
import { DEFAULT_LINE_LABEL } from "@/lib/assembly/shared-records";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { shortRecordId } from "@/lib/utils/dates";

describe("recordLineLabel", () => {
  const day = "2026-10-01";

  it("shows the canonical line key", () => {
    assert.equal(
      recordLineLabel({ formName: MANAGEMENT_BOARD_FORM_NAME, productionLineKey: " L2 ", productionDayKey: day }),
      "L2",
    );
  });

  it("labels keyless boards, defect reports and PCRs on a production day as the default line", () => {
    for (const formName of [MANAGEMENT_BOARD_FORM_NAME, DEFECT_LOSS_REPORT_FORM_NAME, PCR_ASSEMBLY_FORM_NAME]) {
      assert.equal(recordLineLabel({ formName, productionLineKey: null, productionDayKey: day }), DEFAULT_LINE_LABEL);
      assert.equal(recordLineLabel({ formName, productionLineKey: "  ", productionDayKey: day }), DEFAULT_LINE_LABEL);
    }
  });

  it("shows a PCR's source line", () => {
    assert.equal(
      recordLineLabel({ formName: PCR_ASSEMBLY_FORM_NAME, productionLineKey: "2", productionDayKey: day }),
      "2",
    );
  });

  it("doesn't call legacy records without a production day the default line", () => {
    for (const formName of [MANAGEMENT_BOARD_FORM_NAME, DEFECT_LOSS_REPORT_FORM_NAME, PCR_ASSEMBLY_FORM_NAME]) {
      assert.equal(recordLineLabel({ formName, productionLineKey: null, productionDayKey: null }), null);
    }
  });

  it("shows nothing for forms that aren't tied to a line", () => {
    assert.equal(
      recordLineLabel({ formName: "Molding Tally Sheet", productionLineKey: null, productionDayKey: day }),
      null,
    );
  });
});

describe("shortRecordId", () => {
  it("tells apart cuids created in the same moment", () => {
    const a = "cmg7x2k1a0001abcd1234wxyz";
    const b = "cmg7x2k1a0002abcd5678qrst";
    assert.equal(a.slice(0, 8), b.slice(0, 8));
    assert.notEqual(shortRecordId(a), shortRecordId(b));
    assert.equal(shortRecordId(a), "1234wxyz");
  });

  it("returns short ids unchanged", () => {
    assert.equal(shortRecordId("abc"), "abc");
  });
});
