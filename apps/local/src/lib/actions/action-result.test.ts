import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  actionFailure,
  isTechnicalErrorMessage,
  toErrorMessage,
} from "./action-result";
import { ZodError, z } from "zod";
import { Prisma } from "@prisma/client";
import { SystemBusyError } from "@/lib/services/assembly-record-lock";

describe("isTechnicalErrorMessage", () => {
  it("flags Prisma and connection noise", () => {
    assert.equal(isTechnicalErrorMessage("Invalid `prisma.user.findUnique()`"), true);
    assert.equal(isTechnicalErrorMessage("Can't reach database server"), true);
    assert.equal(isTechnicalErrorMessage("connect ECONNREFUSED 127.0.0.1:3307"), true);
    assert.equal(isTechnicalErrorMessage("P2002 Unique constraint failed"), true);
    assert.equal(isTechnicalErrorMessage("SQLITE_BUSY"), true);
  });

  it("allows short business messages", () => {
    assert.equal(isTechnicalErrorMessage("Submission not found"), false);
    assert.equal(isTechnicalErrorMessage("Unauthorized"), false);
    assert.equal(isTechnicalErrorMessage("Username already exists"), false);
  });

  it("flags overly long messages", () => {
    assert.equal(isTechnicalErrorMessage("x".repeat(201)), true);
  });
});

describe("toErrorMessage", () => {
  it("uses Error.message for business errors", () => {
    assert.equal(toErrorMessage(new Error("boom"), "fallback"), "boom");
  });

  it("uses fallback for technical Error messages", () => {
    assert.equal(
      toErrorMessage(new Error("connect ECONNREFUSED 127.0.0.1:3307"), "Unable to save"),
      "Unable to save",
    );
  });

  it("uses fallback for unknown", () => {
    assert.equal(toErrorMessage(null, "fallback"), "fallback");
  });

  it("shows a clear busy message for lock timeouts and exhausted retries", () => {
    const busy = "The system is busy, please try again.";
    assert.equal(toErrorMessage(new SystemBusyError(), "fallback"), busy);
    assert.equal(
      toErrorMessage(
        new Prisma.PrismaClientKnownRequestError("Lock wait timeout exceeded", {
          code: "P2034",
          clientVersion: "test",
        }),
        "fallback",
      ),
      busy,
    );
    assert.equal(toErrorMessage(new Error("SQLITE_BUSY: database is locked"), "fallback"), busy);
  });

  it("joins Zod issues", () => {
    const parsed = z.object({ name: z.string().min(1) }).safeParse({ name: "" });
    assert.equal(parsed.success, false);
    if (!parsed.success) {
      const msg = toErrorMessage(new ZodError(parsed.error.issues), "fallback");
      assert.ok(msg.length > 0);
      assert.notEqual(msg, "fallback");
    }
  });
});

describe("actionFailure", () => {
  it("returns business Error.message to the client", () => {
    const result = actionFailure(new Error("Submission not found"), {
      module: "test",
      operation: "unit",
      fallback: "Unable to load the record. Please try again.",
    });
    assert.deepEqual(result, { success: false, error: "Submission not found" });
  });

  it("returns fallback for technical errors", () => {
    const result = actionFailure(new Error("Invalid `prisma.formSubmission.create()`"), {
      module: "test",
      operation: "unit",
      fallback: "Unable to save the record. Please try again.",
    });
    assert.deepEqual(result, {
      success: false,
      error: "Unable to save the record. Please try again.",
    });
  });
});
