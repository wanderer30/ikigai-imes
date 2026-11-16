import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHIFT_OPTIONS } from "@/lib/constants/defect-loss-report";
import { SHIFT_1_SLOTS, SHIFT_2_SLOTS } from "@/lib/constants/management-board";
import {
  buildDefectReportCapture,
  deriveCaptureFields,
  formatManilaIso,
  signDefectReportCapture,
  verifyDefectReportCapture,
} from "./defect-report-capture";

const SECRET = "test-secret";
const USER = "user-a";
const REPORT_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

function at(isoManila: string): Date {
  return new Date(isoManila);
}

function slotAt(time: string, day = "2026-10-02"): string {
  return deriveCaptureFields(at(`${day}T${time}+08:00`)).slotLabel;
}

describe("deriveCaptureFields: slot mapping", () => {
  it("maps the start and last minute of every slot to that slot", () => {
    for (const label of [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS]) {
      const [start] = label.split("-");
      const [h, m] = start!.split(":").map(Number);
      const day = h! < 6 ? "2026-10-03" : "2026-10-02";
      const time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
      assert.equal(slotAt(time, day), label, `start of ${label}`);
    }
    assert.equal(slotAt("06:59:59"), "6:15-7:00");
    assert.equal(slotAt("17:59:00"), "17:00-18:00");
    assert.equal(slotAt("23:59:59"), "23:30-00:00");
    assert.equal(slotAt("05:59:59", "2026-10-03"), "5:00-6:00");
  });

  it("maps each of the eight break gaps to the preceding slot", () => {
    assert.equal(slotAt("08:05:00"), "7:00-8:00");
    assert.equal(slotAt("10:45:00"), "10:00-10:30");
    assert.equal(slotAt("13:10:00"), "12:00-13:00");
    assert.equal(slotAt("15:05:00"), "14:00-15:00");
    assert.equal(slotAt("20:10:00"), "19:00-20:00");
    assert.equal(slotAt("23:00:00"), "22:00-22:30");
    assert.equal(slotAt("01:10:00", "2026-10-03"), "00:00-1:00");
    assert.equal(slotAt("03:05:00", "2026-10-03"), "2:00-3:00");
  });

  it("maps 06:00-06:15 to the first slot of the new production day", () => {
    const fields = deriveCaptureFields(at("2026-10-02T06:05:00+08:00"));
    assert.equal(fields.slotLabel, "6:15-7:00");
    assert.equal(fields.productionDayKey, "2026-10-02");
  });

  it("splits production days at 06:00:00", () => {
    const before = deriveCaptureFields(at("2026-10-03T05:59:59+08:00"));
    const after = deriveCaptureFields(at("2026-10-03T06:00:00+08:00"));
    assert.equal(before.productionDayKey, "2026-10-02");
    assert.equal(before.slotLabel, "5:00-6:00");
    assert.equal(after.productionDayKey, "2026-10-03");
    assert.equal(after.slotLabel, "6:15-7:00");
  });

  it("switches shift at 18:00", () => {
    assert.equal(deriveCaptureFields(at("2026-10-02T17:59:00+08:00")).shift, SHIFT_OPTIONS[0].value);
    assert.equal(deriveCaptureFields(at("2026-10-02T18:00:00+08:00")).shift, SHIFT_OPTIONS[1].value);
  });

  it("ignores seconds", () => {
    assert.equal(slotAt("08:59:59"), slotAt("08:59:00"));
  });
});

describe("buildDefectReportCapture", () => {
  it("stores Manila wall time and a normalized line", () => {
    const capture = buildDefectReportCapture({
      now: new Date("2026-10-02T06:05:31Z"),
      lineKey: " 2 ",
      reportId: REPORT_ID,
    });
    assert.equal(capture.reportedAt, "2026-10-02T14:05:31+08:00");
    assert.equal(capture.lineKey, "2");
    assert.equal(capture.productionDayKey, "2026-10-02");
    assert.equal(capture.slotLabel, "14:00-15:00");
    assert.equal(formatManilaIso(new Date("2026-10-02T21:00:00Z")), "2026-10-03T05:00:00+08:00");
  });

  it("keeps an explicit production day and slot instead of the current hour", () => {
    const capture = buildDefectReportCapture({
      now: at("2026-10-14T19:30:00+08:00"),
      lineKey: "1",
      reportId: REPORT_ID,
      productionDayKey: "2026-10-14",
      slotLabel: "8:15-9:00",
    });
    assert.equal(capture.reportedAt, "2026-10-14T19:30:00+08:00");
    assert.equal(capture.productionDayKey, "2026-10-14");
    assert.equal(capture.slotLabel, "8:15-9:00");
    assert.equal(capture.shift, SHIFT_OPTIONS[0].value);
    const token = signDefectReportCapture(capture, USER, SECRET);
    const verified = verifyDefectReportCapture({
      capture,
      captureToken: token,
      userId: USER,
      now: at("2026-10-14T19:40:00+08:00"),
      secret: SECRET,
    });
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.capture.productionDayKey, "2026-10-14");
      assert.equal(verified.capture.slotLabel, "8:15-9:00");
    }
  });
});

describe("verifyDefectReportCapture", () => {
  const now = at("2026-10-02T14:10:00+08:00");
  const capture = buildDefectReportCapture({
    now: at("2026-10-02T14:05:31+08:00"),
    lineKey: "1",
    reportId: REPORT_ID,
  });
  const token = signDefectReportCapture(capture, USER, SECRET);

  function verify(overrides: {
    capture?: Partial<typeof capture>;
    token?: string;
    userId?: string;
    now?: Date;
  } = {}) {
    return verifyDefectReportCapture({
      capture: { ...capture, ...overrides.capture },
      captureToken: overrides.token ?? token,
      userId: overrides.userId ?? USER,
      now: overrides.now ?? now,
      secret: SECRET,
    });
  }

  it("accepts an untouched capture and re-derives day, slot and shift", () => {
    const result = verify();
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.capture.slotLabel, "14:00-15:00");
      assert.equal(result.capture.productionDayKey, "2026-10-02");
      assert.equal(result.capture.shift, SHIFT_OPTIONS[0].value);
    }
  });

  it("rejects a tampered time, a changed line, another user and a bad token", () => {
    assert.deepEqual(verify({ capture: { reportedAt: "2026-10-02T13:05:31+08:00" } }), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(verify({ capture: { lineKey: "2" } }), { ok: false, reason: "invalid" });
    assert.deepEqual(verify({ userId: "user-b" }), { ok: false, reason: "invalid" });
    assert.deepEqual(verify({ token: "00" }), { ok: false, reason: "invalid" });
    assert.deepEqual(verify({ capture: { reportId: "not-a-uuid" } }), {
      ok: false,
      reason: "invalid",
    });
  });

  it("rejects an unnormalized line key even with a valid signature", () => {
    const spaced = { ...capture, lineKey: " 1" };
    const result = verifyDefectReportCapture({
      capture: spaced,
      captureToken: signDefectReportCapture(spaced, USER, SECRET),
      userId: USER,
      now,
      secret: SECRET,
    });
    assert.deepEqual(result, { ok: false, reason: "invalid" });
  });

  it("rejects a capture from the future", () => {
    assert.deepEqual(verify({ now: at("2026-10-02T14:00:00+08:00") }), {
      ok: false,
      reason: "future",
    });
  });

  it("expires after the end of the next production day", () => {
    assert.equal(verify({ now: at("2026-10-04T05:59:00+08:00") }).ok, true);
    assert.deepEqual(verify({ now: at("2026-10-04T06:01:00+08:00") }), {
      ok: false,
      reason: "expired",
    });
  });

  it("keeps the captured slot when submitted after the hour or after 06:00", () => {
    const late = verify({ now: at("2026-10-02T15:20:00+08:00") });
    assert.equal(late.ok && late.capture.slotLabel, "14:00-15:00");

    const early = buildDefectReportCapture({
      now: at("2026-10-03T05:58:00+08:00"),
      lineKey: "1",
      reportId: REPORT_ID,
    });
    const rolled = verifyDefectReportCapture({
      capture: early,
      captureToken: signDefectReportCapture(early, USER, SECRET),
      userId: USER,
      now: at("2026-10-03T06:05:00+08:00"),
      secret: SECRET,
    });
    assert.equal(rolled.ok, true);
    if (rolled.ok) {
      assert.equal(rolled.capture.productionDayKey, "2026-10-02");
      assert.equal(rolled.capture.slotLabel, "5:00-6:00");
    }
  });
});
