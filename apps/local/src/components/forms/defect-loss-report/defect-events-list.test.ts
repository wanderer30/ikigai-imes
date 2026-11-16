import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { describeLine } from "@/components/forms/assembly-record/LineSelect";
import { formatReportedTime } from "@/components/forms/defect-loss-report/pending-defect-event";
import { submissionStatusLabels } from "@/lib/constants";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { canEditSubmission } from "@/lib/submission-access";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function source(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), "utf8");
}

describe("DefectEventsList", () => {
  const list = source("components/forms/defect-loss-report/DefectEventsList.tsx");

  it("renders the saved event details", () => {
    for (const column of [
      "Time",
      "Slot",
      "Shift",
      "Line",
      "FG total",
      "IP total",
      "Reporter",
      "Status",
    ]) {
      assert.ok(list.includes(column), column);
    }
    assert.match(list, /events\.map\(\(event\)/);
    assert.match(list, /formatReportedTime\(event\.reportedAt\)/);
    assert.match(list, /event\.slotLabel/);
    assert.match(list, /event\.shift/);
    assert.match(list, /describeLine\(event\.lineKey\)/);
    assert.match(list, /event\.fgTotal/);
    assert.match(list, /event\.ipTotal/);
    assert.match(list, /event\.reporterName/);
    assert.match(list, /event\.status/);
    assert.equal(formatReportedTime("2026-10-13T07:15:00+08:00"), "07:15");
    assert.equal(describeLine("2"), "Line 2");
    assert.equal(submissionStatusLabels[SubmissionStatus.PENDING], "Pending");
  });

  it("shows a clear empty state", () => {
    assert.match(list, /events\.length === 0/);
    assert.ok(list.includes("No defect reports for this production day yet."));
  });
});

describe("Assembly defect report wiring", () => {
  const page = source("app/(protected)/forms/assembly/page.tsx");
  const tab = source("components/forms/assembly-record/AssemblyManagementBoardTab.tsx");
  const board = source("components/forms/management-board/ManagementBoardForm.tsx");
  const workflow = source("components/forms/defect-loss-report/DefectReportWorkflow.tsx");
  const list = source("components/forms/defect-loss-report/DefectEventsList.tsx");

  it("loads the production day once and filters that list on the PMB tab", () => {
    assert.equal(page.match(/listDefectEventsForDay\(/g)?.length, 1);
    assert.match(page, /listDefectEventsForDay\(productionDayKey\)/);
    assert.match(board, /defectEventsForLine\(/);
    assert.match(board, /hourlyReportManager\(/);
    assert.doesNotMatch(tab, /listDefectEventsForDay/);
    assert.doesNotMatch(board, /DefectEventsList/);
    assert.doesNotMatch(list, /listDefectEventsForDay|fetch\(|pmb-defect-projection/);
  });

  it("edits a listed report in Records and cancels instead of deleting", () => {
    assert.match(board, /HOURLY_REPORT_BUTTON_LABEL/);
    assert.match(board, /hourlyReportManager\(/);
    assert.match(board, /hourlyReportRowActions\(/);
    assert.match(board, /setManagedSlot\(slot\)/);
    assert.doesNotMatch(board, /label="View"|<summary|>Open</);
    assert.doesNotMatch(board, /openDefectReport\(/);
    assert.doesNotMatch(board, /deleteSubmission/);
    assert.match(board, /slotLabel: slot/);
    assert.match(board, /defectReportEditHref\(report\.id\)/);
    assert.match(board, /cancelDefectReportAction\(cancelId\)/);
    assert.match(board, /router\.refresh\(\)/);
    assert.match(workflow, /registerDefectReportOpener\(openSubmitted\)/);
    assert.match(workflow, /mode="view"/);
  });

  it("returns to the PMB after a report is saved or cancelled", () => {
    const submitted = workflow.slice(
      workflow.indexOf("const handleEventSubmitted"),
      workflow.indexOf("const backToPmb"),
    );
    assert.match(submitted, /returnToPmb\(\)/);
    assert.doesNotMatch(submitted, /openSubmitted/);
    const cancel = workflow.slice(
      workflow.indexOf("const handleCancelReport"),
      workflow.indexOf("const conflictDialog"),
    );
    assert.match(cancel, /returnToPmb\(\)/);
    assert.doesNotMatch(cancel, /openSubmitted/);
    assert.match(workflow, /router\.refresh\(\)/);
    assert.match(
      source("app/(protected)/records/[submissionId]/edit/page.tsx"),
      /assemblyReturnHref\(/,
    );
  });

  it("keeps authorized edits on the Records page", () => {
    assert.match(workflow, /canEditSubmission\(/);
    assert.match(workflow, /defectReportEditHref\(record\.submissionId\)/);
    assert.equal(
      canEditSubmission(
        {
          createdBy: "user-1",
          status: SubmissionStatus.PENDING,
          formName: DEFECT_LOSS_REPORT_FORM_NAME,
        },
        "user-1",
        UserRole.STANDARD_USER,
      ),
      true,
    );
    assert.equal(
      canEditSubmission(
        {
          createdBy: "user-1",
          status: SubmissionStatus.DONE,
          formName: DEFECT_LOSS_REPORT_FORM_NAME,
        },
        "user-1",
        UserRole.STANDARD_USER,
      ),
      false,
    );
  });

  it("does not add a defect projection from the list", () => {
    assert.doesNotMatch(tab, /pmb-defect-projection|recalculateSlot|submitDefectReport/);
    assert.doesNotMatch(list, /pmb-defect-projection|recalculateSlot|submitDefectReport/);
  });
});
