import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SubmissionStatus, UserRole } from "@prisma/client";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import {
  DASHBOARD_QUANTITY_EXCLUDED_FORM_NAMES,
  SHARED_ASSEMBLY_FORM_NAMES,
  isSharedAssemblyForm,
} from "@/lib/constants/shared-assembly-forms";
import {
  StatusConflictError,
  canDeleteSubmission,
  canEditSubmission,
  canViewSubmission,
  resolveSaveStatus,
} from "./submission-access";

const OTHER_FORM = "Molding Tally Sheet";
const { ADMIN, STANDARD_USER } = UserRole;

describe("resolveSaveStatus", () => {
  const { PENDING, DONE, NEEDS_REVISION, CANCELLED } = SubmissionStatus;

  it("standard users always keep the stored status", () => {
    assert.equal(resolveSaveStatus({ role: STANDARD_USER, requested: DONE, base: PENDING, current: PENDING }), PENDING);
    assert.equal(
      resolveSaveStatus({ role: STANDARD_USER, requested: PENDING, base: PENDING, current: NEEDS_REVISION }),
      NEEDS_REVISION,
    );
  });

  it("an admin who did not change status keeps a newer stored status", () => {
    assert.equal(resolveSaveStatus({ role: ADMIN, requested: PENDING, base: PENDING, current: DONE }), DONE);
  });

  it("an admin's deliberate change applies when the loaded status is still current", () => {
    assert.equal(resolveSaveStatus({ role: ADMIN, requested: DONE, base: PENDING, current: PENDING }), DONE);
  });

  it("an admin's deliberate change from a stale status conflicts, unless it already matches", () => {
    assert.throws(
      () => resolveSaveStatus({ role: ADMIN, requested: CANCELLED, base: PENDING, current: DONE }),
      StatusConflictError,
    );
    assert.equal(resolveSaveStatus({ role: ADMIN, requested: DONE, base: PENDING, current: DONE }), DONE);
  });

  it("without a base status, an admin's request is compared with the stored status", () => {
    assert.equal(resolveSaveStatus({ role: ADMIN, requested: DONE, base: undefined, current: PENDING }), DONE);
    assert.equal(resolveSaveStatus({ role: ADMIN, requested: PENDING, base: undefined, current: PENDING }), PENDING);
  });
});

describe("shared Assembly forms", () => {
  it("are PMB, PCR and DLR", () => {
    assert.deepEqual(
      [...SHARED_ASSEMBLY_FORM_NAMES].sort(),
      [DEFECT_LOSS_REPORT_FORM_NAME, MANAGEMENT_BOARD_FORM_NAME, PCR_ASSEMBLY_FORM_NAME].sort(),
    );
    assert.equal(isSharedAssemblyForm(OTHER_FORM), false);
    assert.equal(isSharedAssemblyForm(null), false);
  });

  it("exclude DLR and PCR (not PMB) from dashboard quantities", () => {
    assert.deepEqual(
      [...DASHBOARD_QUANTITY_EXCLUDED_FORM_NAMES].sort(),
      [DEFECT_LOSS_REPORT_FORM_NAME, PCR_ASSEMBLY_FORM_NAME].sort(),
    );
  });
});

describe("canViewSubmission", () => {
  it("lets every user view shared Assembly records", () => {
    for (const formName of SHARED_ASSEMBLY_FORM_NAMES) {
      assert.equal(canViewSubmission({ createdBy: "a", formName }, "b", STANDARD_USER), true);
    }
  });

  it("keeps other forms private to the creator and admins", () => {
    assert.equal(canViewSubmission({ createdBy: "a", formName: OTHER_FORM }, "b", STANDARD_USER), false);
    assert.equal(canViewSubmission({ createdBy: "a", formName: OTHER_FORM }, "a", STANDARD_USER), true);
    assert.equal(canViewSubmission({ createdBy: "a", formName: OTHER_FORM }, "b", ADMIN), true);
  });

  it("reads the form name from the nested version", () => {
    const submission = { createdBy: "a", formVersion: { form: { name: PCR_ASSEMBLY_FORM_NAME } } };
    assert.equal(canViewSubmission(submission, "b", STANDARD_USER), true);
  });
});

describe("canEditSubmission", () => {
  it("lets any user edit a Pending or Needs Revision shared record", () => {
    for (const status of [SubmissionStatus.PENDING, SubmissionStatus.NEEDS_REVISION]) {
      assert.equal(
        canEditSubmission({ createdBy: "a", status, formName: PCR_ASSEMBLY_FORM_NAME }, "b", STANDARD_USER),
        true,
      );
    }
  });

  it("does not let users edit done or cancelled shared records", () => {
    for (const status of [SubmissionStatus.DONE, SubmissionStatus.CANCELLED]) {
      assert.ok(status);
      assert.equal(
        canEditSubmission({ createdBy: "a", status, formName: DEFECT_LOSS_REPORT_FORM_NAME }, "a", STANDARD_USER),
        false,
      );
    }
  });

  it("keeps the creator-only rule for other forms", () => {
    const pending = { createdBy: "a", status: SubmissionStatus.PENDING, formName: OTHER_FORM };
    assert.equal(canEditSubmission(pending, "b", STANDARD_USER), false);
    assert.equal(canEditSubmission(pending, "a", STANDARD_USER), true);
    assert.equal(canEditSubmission(pending, "b", ADMIN), true);
  });
});

describe("canDeleteSubmission", () => {
  it("blocks deleting a v2 DLR, even for an admin", () => {
    assert.equal(
      canDeleteSubmission({ formName: DEFECT_LOSS_REPORT_FORM_NAME, idempotencyKey: "dlr:1" }, ADMIN),
      false,
    );
  });

  it("still allows admins to delete v1 DLRs and other forms", () => {
    assert.equal(
      canDeleteSubmission({ formName: DEFECT_LOSS_REPORT_FORM_NAME, idempotencyKey: null }, ADMIN),
      true,
    );
    assert.equal(canDeleteSubmission({ formName: MANAGEMENT_BOARD_FORM_NAME }, ADMIN), true);
    assert.equal(canDeleteSubmission({ formName: OTHER_FORM }, ADMIN), true);
  });

  it("is admin-only", () => {
    assert.equal(canDeleteSubmission({ formName: OTHER_FORM }, STANDARD_USER), false);
  });
});
