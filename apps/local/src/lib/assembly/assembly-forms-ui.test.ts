import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { SubmissionStatus } from "@prisma/client";
import { reportDefectUnavailableReason } from "@/components/forms/assembly-record/useAssemblyRecordWorkflow";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { DLR_V2_UNAVAILABLE_MESSAGE } from "@/lib/constants/shared-assembly-forms";
import {
  assemblyTabForms,
  canReporterCancelDefectReport,
  assemblyReturnHref,
  defectEventsForLine,
  defectEventsForSlot,
  defectReportChoiceLabel,
  categoryDefectReportHref,
  categoryReportCanDiscard,
  defectReportEditHref,
  displayedHourlyDefectQty,
  hourlyDefectTotal,
  categoryHourTotal,
  hourlyReportDestination,
  hourlyReportDestinationForSlot,
  hourlyReportManager,
  hourlyReportRowActions,
  pcrHeaderActions,
  resolveInitialFormId,
} from "./assembly-forms-ui";

const FORMS = [
  { id: "pmb", name: MANAGEMENT_BOARD_FORM_NAME },
  { id: "dlr", name: DEFECT_LOSS_REPORT_FORM_NAME },
  { id: "pcr", name: PCR_ASSEMBLY_FORM_NAME },
];

const formsDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../components/forms",
);

function source(relativePath: string): string {
  return readFileSync(path.join(formsDir, relativePath), "utf8");
}

describe("defectEventsForLine", () => {
  const events = [
    { id: "line-2", lineKey: "2" },
    { id: "line-1", lineKey: "1" },
    { id: "default", lineKey: null },
    { id: "blank", lineKey: "  " },
  ];

  it("keeps only the selected line", () => {
    assert.deepEqual(
      defectEventsForLine(events, "2").map((event) => event.id),
      ["line-2"],
    );
  });

  it("treats a blank line key as the default line", () => {
    assert.deepEqual(
      defectEventsForLine(events, null).map((event) => event.id),
      ["default", "blank"],
    );
  });

  it("does not show another line when none is selected yet", () => {
    assert.deepEqual(defectEventsForLine(events, undefined), []);
  });
});

describe("hourly defect totals", () => {
  const slot = "19:00-20:00";
  const events = [
    { id: "a", slotLabel: slot, status: "PENDING", fgTotal: 2, ipTotal: 2, reportedAt: "2026-10-14T19:00:35+08:00" },
    { id: "b", slotLabel: slot, status: "PENDING", fgTotal: 1, ipTotal: 0, reportedAt: "2026-10-14T19:10:00+08:00" },
    { id: "c", slotLabel: slot, status: "CANCELLED", fgTotal: 9, ipTotal: 9, reportedAt: "2026-10-14T19:20:00+08:00" },
    { id: "d", slotLabel: "8:15-9:00", status: "PENDING", fgTotal: 4, ipTotal: 1, reportedAt: "2026-10-14T08:20:00+08:00" },
  ];

  it("adds finished goods and in-process totals for the hour and skips cancelled reports", () => {
    assert.equal(hourlyDefectTotal(events, slot), 5);
    assert.equal(hourlyDefectTotal(events, "8:15-9:00"), 5);
    assert.equal(hourlyDefectTotal([], slot), 0);
    assert.deepEqual(
      defectEventsForSlot(events, slot).map((event) => event.id),
      ["a", "b", "c"],
    );
    assert.equal(defectReportChoiceLabel(events[2]!), "19:20 · 18, cancelled");
  });

  it("offers a new report when the hour has none, and lists reports without opening edit", () => {
    const none = hourlyReportManager(events, "12:00-13:00");
    assert.equal(none.buttonLabel, "+ Report");
    assert.deepEqual(none.reports, []);
    assert.equal(none.offer, "new-report");
    assert.equal(none.canStartAnother, true);
    assert.equal(none.opensExistingInEdit, false);

    const one = hourlyReportManager(
      events.filter((event) => event.id === "d"),
      "8:15-9:00",
    );
    assert.equal(one.buttonLabel, "+ Report");
    assert.deepEqual(one.reports.map((event) => event.id), ["d"]);
    assert.equal(one.offer, "list");
    assert.equal(one.canStartAnother, true);
    assert.equal(one.opensExistingInEdit, false);

    const many = hourlyReportManager(events, slot);
    assert.equal(many.buttonLabel, "+ Report");
    assert.deepEqual(many.reports.map((event) => event.id), ["a", "b", "c"]);
    assert.equal(many.offer, "list");
    assert.equal(many.canStartAnother, true);
    assert.equal(many.opensExistingInEdit, false);
    assert.equal(hourlyDefectTotal(many.reports, slot), 5);
  });
});

describe("hourly report ownership", () => {
  const events = [
    { slotLabel: "8:15-9:00", status: "PENDING", fgTotal: 2, ipTotal: 1 },
    { slotLabel: "9:00-10:00", status: "CANCELLED", fgTotal: 4, ipTotal: 0 },
  ];

  it("opens the DLR manager only while an eligible Defect Loss Report owns the hour", () => {
    assert.equal(hourlyReportDestination(true), "dlr-manager");
    assert.equal(hourlyReportDestination(false), "category-form");
    const pendingDlr = [{ slotLabel: "17:00-18:00", status: "PENDING", fgTotal: 4, ipTotal: 0 }];
    assert.equal(hourlyReportDestinationForSlot(pendingDlr, "17:00-18:00"), "dlr-manager");
    assert.equal(displayedHourlyDefectQty(pendingDlr, "17:00-18:00", 9), 4);
    const cancelledDlr = [{ slotLabel: "17:00-18:00", status: "CANCELLED", fgTotal: 4, ipTotal: 0 }];
    assert.equal(
      hourlyReportDestinationForSlot(cancelledDlr, "17:00-18:00"),
      "category-form",
    );
    assert.equal(hourlyReportDestinationForSlot(pendingDlr, "8:15-9:00"), "category-form");
    assert.equal(categoryHourTotal([{ status: "PENDING", total: 1 }, { status: "CANCELLED", total: 5 }]), 1);
    assert.equal(displayedHourlyDefectQty(events, "8:15-9:00", 9), 3);
    assert.equal(displayedHourlyDefectQty(events, "9:00-10:00", 4), 4);
    assert.equal(displayedHourlyDefectQty(events, "12:00-13:00", ""), "");
    const href = categoryDefectReportHref({
      productionDayKey: "2026-10-15",
      lineKey: null,
      slotLabel: "12:00-13:00",
    });
    assert.match(href, /^\/forms\/assembly\/category-defect\?/);
    assert.match(href, /returnTo=%2Fforms%2Fassembly/);
  });

  it("opens the category defect form directly from + Report", () => {
    const board = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../components/forms/management-board/ManagementBoardForm.tsx",
      ),
      "utf8",
    );
    assert.match(board, /hourlyReportDestinationForSlot\(lineDefectEvents, slot\)/);
    assert.match(board, /CategoryDefectReportDialog/);
    assert.match(board, /setCategoryEditor\(\{ slot, reportId: null \}\)/);
    assert.equal(board.includes("CategoryHourManager"), false);
  });

  it("discards a category report only when every quantity still matches the snapshot", () => {
    const initial = { assembly: "", molding: "2" };
    assert.equal(categoryReportCanDiscard({ assembly: "", molding: "2" }, initial), true);
    assert.equal(categoryReportCanDiscard({ assembly: "  ", molding: " 2 " }, initial), true);
    assert.equal(categoryReportCanDiscard({ assembly: "1", molding: "2" }, initial), false);
    assert.equal(categoryReportCanDiscard({ assembly: "", molding: "" }, initial), false);
  });
});

describe("hourly report row actions", () => {
  const viewer = { userId: "u1", isAdmin: false };

  it("gives the reporter Edit and Cancel, and never Open or delete", () => {
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u1", status: "PENDING" }, viewer),
      ["edit", "cancel"],
    );
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u1", status: "NEEDS_REVISION" }, viewer),
      ["edit", "cancel"],
    );
  });

  it("lets another user edit a shared pending report but not cancel it", () => {
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u2", status: "PENDING" }, viewer),
      ["edit"],
    );
  });

  it("offers nothing to the reporter once the report is done or cancelled", () => {
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u1", status: "DONE" }, viewer),
      [],
    );
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u1", status: "CANCELLED" }, viewer),
      [],
    );
  });

  it("lets an admin edit and cancel an open report, but not cancel twice", () => {
    const admin = { userId: "admin", isAdmin: true };
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u1", status: "DONE" }, admin),
      ["edit", "cancel"],
    );
    assert.deepEqual(
      hourlyReportRowActions({ createdBy: "u1", status: "CANCELLED" }, admin),
      ["edit"],
    );
  });

  it("drops a cancelled report's finished-goods and in-process quantities from the hour", () => {
    const slot = "19:00-20:00";
    const open = [
      { slotLabel: slot, status: "PENDING", fgTotal: 2, ipTotal: 2 },
      { slotLabel: slot, status: "PENDING", fgTotal: 1, ipTotal: 0 },
    ];
    assert.equal(hourlyDefectTotal(open, slot), 5);
    assert.equal(
      hourlyDefectTotal(
        [
          { slotLabel: slot, status: "CANCELLED", fgTotal: 2, ipTotal: 2 },
          open[1]!,
        ],
        slot,
      ),
      1,
    );
  });

  it("chooses actions separately for each report in the same hour", () => {
    const reports = [
      { id: "a", createdBy: "u1", status: "PENDING" },
      { id: "b", createdBy: "u2", status: "PENDING" },
      { id: "c", createdBy: "u1", status: "CANCELLED" },
    ];
    assert.deepEqual(
      reports.map((report) => hourlyReportRowActions(report, viewer)),
      [["edit", "cancel"], ["edit"], []],
    );
    for (const report of reports) {
      const actions = hourlyReportRowActions(report, viewer) as string[];
      assert.equal(actions.includes("open"), false);
      assert.equal(actions.includes("delete"), false);
    }
  });
});

describe("defect report return path", () => {
  it("returns an edit only to the Assembly board", () => {
    assert.equal(
      defectReportEditHref("abc"),
      "/records/abc/edit?returnTo=%2Fforms%2Fassembly",
    );
    assert.equal(assemblyReturnHref("/forms/assembly"), "/forms/assembly");
    assert.equal(assemblyReturnHref(undefined), null);
    assert.equal(assemblyReturnHref("/records/abc"), null);
    assert.equal(assemblyReturnHref("https://example.invalid"), null);
  });
});

describe("assemblyTabForms", () => {
  it("drops the Defect Loss Report and keeps the order", () => {
    assert.deepEqual(
      assemblyTabForms(FORMS).map((form) => form.id),
      ["pmb", "pcr"],
    );
  });
});

describe("resolveInitialFormId", () => {
  const tabs = assemblyTabForms(FORMS);

  it("opens the requested tab", () => {
    assert.equal(resolveInitialFormId(tabs, "pcr"), "pcr");
  });

  it("falls back to the first tab for missing, unknown or DLR ids", () => {
    assert.equal(resolveInitialFormId(tabs), "pmb");
    assert.equal(resolveInitialFormId(tabs, null), "pmb");
    assert.equal(resolveInitialFormId(tabs, "nope"), "pmb");
    assert.equal(resolveInitialFormId(tabs, "dlr"), "pmb");
  });

  it("returns an empty id when there are no tabs", () => {
    assert.equal(resolveInitialFormId([], "pcr"), "");
  });
});

describe("pcrHeaderActions", () => {
  it("is read-only with Edit until editing", () => {
    assert.deepEqual(pcrHeaderActions({ editing: false, canEdit: true }), {
      showEdit: true,
      showCancel: false,
      showSave: false,
      readOnly: true,
    });
  });

  it("hides Edit when the user may not edit", () => {
    assert.equal(pcrHeaderActions({ editing: false, canEdit: false }).showEdit, false);
  });

  it("shows Cancel and Save Changes while editing", () => {
    assert.deepEqual(pcrHeaderActions({ editing: true, canEdit: true }), {
      showEdit: false,
      showCancel: true,
      showSave: true,
      readOnly: false,
    });
  });
});

describe("canReporterCancelDefectReport", () => {
  it("lets the reporter cancel while Pending", () => {
    assert.equal(
      canReporterCancelDefectReport({ createdBy: "u1", status: SubmissionStatus.PENDING }, "u1"),
      true,
    );
  });

  it("does not offer cancel for Needs Revision, Done or Cancelled", () => {
    for (const status of [
      SubmissionStatus.NEEDS_REVISION,
      SubmissionStatus.DONE,
      SubmissionStatus.CANCELLED,
    ]) {
      assert.equal(canReporterCancelDefectReport({ createdBy: "u1", status }, "u1"), false, status);
    }
  });

  it("does not offer cancel to anyone but the reporter, admins included", () => {
    assert.equal(
      canReporterCancelDefectReport({ createdBy: "u1", status: SubmissionStatus.PENDING }, "admin"),
      false,
    );
  });
});

describe("reportDefectUnavailableReason", () => {
  it("requires DLR v2 first", () => {
    assert.equal(
      reportDefectUnavailableReason({ dlrV2Installed: false, dlrV2Error: null }, true),
      DLR_V2_UNAVAILABLE_MESSAGE,
    );
  });

  it("reports a DLR v2 configuration error", () => {
    assert.equal(
      reportDefectUnavailableReason({ dlrV2Installed: true, dlrV2Error: "Missing PMB Slot" }, true),
      "Missing PMB Slot",
    );
  });

  it("requires the DLR form on the Assembly page", () => {
    assert.equal(
      reportDefectUnavailableReason({ dlrV2Installed: true, dlrV2Error: null }, false),
      "Defect Loss Report form is not available",
    );
  });

  it("is enabled when all conditions hold", () => {
    assert.equal(
      reportDefectUnavailableReason({ dlrV2Installed: true, dlrV2Error: null }, true),
      null,
    );
  });
});

describe("Assembly form actions", () => {
  it("has no Save Draft on the DLR or PCR", () => {
    assert.ok(!source("defect-loss-report/DefectLossReportForm.tsx").includes("Save Draft"));
    assert.ok(
      !source("production-control-record-assembly/PCRAssemblyForm.tsx").includes("Save Draft"),
    );
  });

  it("has no Report Defect button inside the DLR", () => {
    assert.ok(!source("DedicatedFormRenderer.tsx").includes("ReportDefectButton"));
    const workflow = source("defect-loss-report/DefectReportWorkflow.tsx");
    assert.ok(!workflow.includes("AssemblyRecordToolbar"));
    assert.ok(!workflow.includes("ReportDefectButton"));
  });
});
