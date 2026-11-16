import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { getProductionDayKey } from "@mes/shared";
import {
  DLR_HOURLY_DEFECT_BANNER,
  DLR_HOURLY_SOURCE_DAY,
  isDlrHourlySourceDay,
  pmbDefectCellsReadOnly,
  reportOwnsDefectCells,
} from "./manual-defect-entry";

const srcRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function source(relativePath: string): string {
  return readFileSync(path.join(srcRoot, relativePath), "utf8");
}

describe("DLR hourly source ownership", () => {
  it("keeps the source day at 2026-10-14", () => {
    assert.equal(DLR_HOURLY_SOURCE_DAY, "2026-10-14");
    assert.match(source("lib/assembly/manual-defect-entry.ts"), /DLR_HOURLY_SOURCE_DAY = "2026-10-14"/);
  });

  it("owns 2026-10-14 and later, and not a missing or earlier key", () => {
    assert.equal(isDlrHourlySourceDay("2026-10-13"), false);
    assert.equal(isDlrHourlySourceDay("2026-10-14"), true);
    assert.equal(isDlrHourlySourceDay("2026-10-15"), true);
    assert.equal(isDlrHourlySourceDay(null), false);
    assert.equal(isDlrHourlySourceDay(undefined), false);
    assert.equal(isDlrHourlySourceDay(""), false);
  });

  it("uses the existing 06:00 Asia/Manila production-day boundary", () => {
    const before = new Date("2026-10-14T05:59:00+08:00");
    const at = new Date("2026-10-14T06:00:00+08:00");
    assert.equal(getProductionDayKey(before), "2026-10-13");
    assert.equal(getProductionDayKey(at), "2026-10-14");
    assert.equal(getProductionDayKey(new Date("2026-10-13T21:59:00Z")), "2026-10-13");
    assert.equal(getProductionDayKey(new Date("2026-10-13T22:00:00Z")), "2026-10-14");
    assert.equal(isDlrHourlySourceDay(getProductionDayKey(before)), false);
    assert.equal(isDlrHourlySourceDay(getProductionDayKey(at)), true);
  });

  it("keeps Defective Qty read-only from the source day, including a stale derived flag", () => {
    assert.equal(pmbDefectCellsReadOnly(false, "2026-10-14"), true);
    assert.equal(pmbDefectCellsReadOnly(true, "2026-10-15"), true);
    assert.equal(pmbDefectCellsReadOnly(true, "2026-10-13"), true);
    assert.equal(pmbDefectCellsReadOnly(false, "2026-10-13"), false);
    assert.equal(pmbDefectCellsReadOnly(false, null), false);
    assert.equal(pmbDefectCellsReadOnly(true, null), true);
  });

  it("report-owns the source day even when the publish cutover is the next day", () => {
    const liveCutover = "2026-10-15";
    assert.equal(reportOwnsDefectCells("2026-10-14", liveCutover), true);
    assert.equal(reportOwnsDefectCells("2026-10-15", liveCutover), true);
    assert.equal(reportOwnsDefectCells("2026-10-13", liveCutover), false);
    assert.equal(reportOwnsDefectCells("2026-10-13", "2026-10-02"), true);
    assert.equal(reportOwnsDefectCells("2026-10-01", "2026-10-02"), false);
    assert.equal(reportOwnsDefectCells(null, liveCutover), false);
    assert.equal(reportOwnsDefectCells("", liveCutover), false);
  });
});

describe("DLR hourly source copy and callers", () => {
  it("states that the hourly total comes from defect reports", () => {
    assert.match(DLR_HOURLY_DEFECT_BANNER, /sum of Defect Loss Reports/);
    assert.match(DLR_HOURLY_DEFECT_BANNER, /not typed on this board/);
    const header = source("components/forms/management-board/ManagementBoardForm.tsx");
    assert.match(header, /DLR_HOURLY_DEFECT_BANNER/);
    assert.equal(header.includes("DefectEventsList"), false);
    assert.match(header, /hourlyDefectTotal/);
    assert.match(header, /productionDayKey: productionDate/);
    assert.match(header, /slotLabel: slot/);
    assert.match(header, /HOURLY_REPORT_BUTTON_LABEL/);
    assert.equal(header.includes('label="View"'), false);
    assert.match(header, /defectReportEditHref\(report\.id\)/);
    assert.match(header, /cancelDefectReportAction\(cancelId\)/);
    assert.equal(header.includes("openDefectReport"), false);
    assert.equal(header.includes("deleteSubmission"), false);
    assert.equal(header.includes("isOperatorOwnedDefectDay"), false);
  });

  it("uses the same ownership rule on every Defective Qty writer", () => {
    assert.match(source("lib/services/submission.service.ts"), /reportOwnsDefectCells/);
    assert.match(source("lib/services/pmb-defect-projection.service.ts"), /reportOwnsDefectCells/);
    assert.match(source("lib/services/pmb-defect-projection.service.ts"), /sumEligibleDefectTotals/);
    assert.equal(
      source("lib/services/pmb-defect-projection.service.ts").includes("isOperatorOwnedDefectDay"),
      false,
    );
    for (const file of [
      "app/(protected)/forms/assembly/page.tsx",
      "lib/actions/management-board-live.actions.ts",
      "lib/actions/assembly-companion.actions.ts",
      "app/(protected)/records/[submissionId]/edit/page.tsx",
    ]) {
      const text = source(file);
      assert.match(text, /isReportOwnedBoard/);
      assert.equal(text.includes("isDerivedBoard"), false);
    }
  });
});
