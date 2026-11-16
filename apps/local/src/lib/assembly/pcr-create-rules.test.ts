import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PCR_SELECT_SOURCE_LINE_MESSAGE,
  PCR_UNKNOWN_SOURCE_LINE_MESSAGE,
  PcrCreateRejectedError,
  resolvePcrCreateDay,
  resolvePcrSourceLine,
} from "@/lib/assembly/pcr-create-rules";

const TODAY = "2026-10-02";

describe("resolvePcrCreateDay", () => {
  it("treats a blank date as today", () => {
    assert.equal(resolvePcrCreateDay("", TODAY), TODAY);
    assert.equal(resolvePcrCreateDay(undefined, TODAY), TODAY);
  });

  it("accepts today's date", () => {
    assert.equal(resolvePcrCreateDay(TODAY, TODAY), TODAY);
    assert.equal(resolvePcrCreateDay(`${TODAY}T08:00`, TODAY), TODAY);
  });

  it("rejects any other day", () => {
    for (const date of ["2026-10-01", "2026-10-03", "not-a-date"]) {
      assert.throws(
        () => resolvePcrCreateDay(date, TODAY),
        (error: unknown) => error instanceof PcrCreateRejectedError,
      );
    }
  });
});

describe("resolvePcrSourceLine", () => {
  it("requires a standard assembly line", () => {
    assert.throws(() => resolvePcrSourceLine(undefined), {
      message: PCR_SELECT_SOURCE_LINE_MESSAGE,
    });
    assert.throws(() => resolvePcrSourceLine(null), {
      message: PCR_SELECT_SOURCE_LINE_MESSAGE,
    });
  });

  it("accepts standard short keys and naming variants", () => {
    assert.equal(resolvePcrSourceLine("1"), "1");
    assert.equal(resolvePcrSourceLine(" 2 "), "2");
    assert.equal(resolvePcrSourceLine("Assembly Line 3"), "3");
    assert.equal(resolvePcrSourceLine("LINE 1"), "1");
  });

  it("rejects non-standard lines", () => {
    assert.throws(() => resolvePcrSourceLine("9"), {
      message: PCR_UNKNOWN_SOURCE_LINE_MESSAGE,
    });
    assert.throws(() => resolvePcrSourceLine("Test Line 1"), {
      message: PCR_UNKNOWN_SOURCE_LINE_MESSAGE,
    });
  });
});
