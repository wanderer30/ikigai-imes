import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DLR_V2_FIELD_LABELS,
  HEADER_FIELD_LABELS,
  SHIFT_OPTIONS,
  fgFieldLabel,
  ipFieldLabel,
} from "@/lib/constants/defect-loss-report";
import {
  addDaysToDayKey,
  buildAvailableLines,
  compareLineKeys,
  fgTotalFromValues,
  formatDefectCellValue,
  formatLineLabel,
  getCutoverDayKey,
  ipTotalFromValues,
  isDefectTotalLabel,
  isDefectQuantityLabel,
  isDerivedBoardDay,
  isEligibleDefectEvent,
  isValidLineKey,
  listAvailableLines,
  normalizeLineKey,
  parseDefectQuantity,
  pickCanonicalBoard,
  pickCanonicalPcr,
  pickCanonicalPcrForLine,
  recalculateDefectTotals,
  selectCanonicalBoardsByLine,
  selectDlrV2Anchor,
  shiftForSlot,
  slotMoveConfirmation,
  sumEligibleDefectTotals,
  sumEligibleFgTotals,
  type AvailableLinesClient,
  type CanonicalCandidate,
  type DefectEventCandidate,
} from "./shared-records";

const DAY = "2026-10-02";

function row(label: string, value: string) {
  return { value, field: { label } };
}

function event(
  overrides: Partial<DefectEventCandidate> & { slot?: string; fg?: string[]; ip?: string[] } = {},
) {
  const { slot = "8:15-9:00", fg = ["3"], ip = [], ...rest } = overrides;
  return {
    idempotencyKey: "dlr:1",
    productionDayKey: DAY,
    productionLineKey: "1",
    status: "PENDING",
    values: [
      row(DLR_V2_FIELD_LABELS.pmbSlot, slot),
      ...fg.map((qty, i) => row(fgFieldLabel(i + 1, "defectQty"), qty)),
      ...ip.map((qty, i) => row(ipFieldLabel(i + 1, "defectQty"), qty)),
    ],
    ...rest,
  } satisfies DefectEventCandidate;
}

function candidate(overrides: Partial<CanonicalCandidate> & { id: string }): CanonicalCandidate {
  return {
    productionDayKey: DAY,
    productionLineKey: null,
    lifecycleStatus: "ACTIVE",
    createdAt: new Date("2026-10-02T07:00:00+08:00"),
    updatedAt: new Date("2026-10-02T07:00:00+08:00"),
    values: [],
    ...overrides,
  };
}

describe("line keys", () => {
  it("normalizes whitespace and empty codes to the default line, like the Pi path", () => {
    assert.equal(normalizeLineKey("  2 "), "2");
    assert.equal(normalizeLineKey(""), null);
    assert.equal(normalizeLineKey("   "), null);
    assert.equal(normalizeLineKey(null), null);
    assert.equal(normalizeLineKey(undefined), null);
  });

  it("labels the default line", () => {
    assert.equal(formatLineLabel(null), "Default line");
    assert.equal(formatLineLabel(" "), "Default line");
    assert.equal(formatLineLabel("A"), "A");
  });

  it("sorts numerically with the default line last", () => {
    const keys: Array<string | null> = [null, "10", "2", "1"];
    assert.deepEqual(keys.sort(compareLineKeys), ["1", "2", "10", null]);
  });
});

describe("buildAvailableLines", () => {
  it("unions board lines and active device lines", () => {
    const lines = buildAvailableLines(["1"], ["1", "2"]);
    assert.deepEqual(lines, [
      { lineKey: "1", hasBoard: true, sources: ["pmb", "device"] },
      { lineKey: "2", hasBoard: false, sources: ["device"] },
    ]);
  });

  it("merges whitespace variants and keeps Default last", () => {
    const lines = buildAvailableLines([null, " 3"], ["", "3 "]);
    assert.deepEqual(
      lines.map((l) => l.lineKey),
      ["3", null],
    );
    assert.equal(lines[1]!.hasBoard, true);
  });

  it("returns a single default line when nothing exists", () => {
    assert.deepEqual(buildAvailableLines([], []), [
      { lineKey: null, hasBoard: false, sources: [] },
    ]);
  });
});

describe("listAvailableLines", () => {
  it("reads only active device line codes and today's canonical boards", async () => {
    let deviceQuery: unknown = null;
    const client = {
      form: { findFirst: async () => ({ id: "pmb" }) },
      formSubmission: {
        findMany: async () => [
          candidate({ id: "b1", productionLineKey: "1" }),
          candidate({ id: "b-other-day", productionLineKey: "9", productionDayKey: "2026-10-01" }),
        ],
      },
      device: {
        findMany: async (args: unknown) => {
          deviceQuery = args;
          return [{ lineCode: " 2 " }];
        },
      },
    } as unknown as AvailableLinesClient;

    const lines = await listAvailableLines(DAY, client);
    assert.deepEqual(
      lines.map((l) => [l.lineKey, l.hasBoard]),
      [
        ["1", true],
        ["2", false],
      ],
    );
    assert.deepEqual(deviceQuery, {
      where: { isActive: true },
      select: { lineCode: true },
      distinct: ["lineCode"],
    });
  });
});

describe("DLR quantities", () => {
  it("sums Defect Quantity and ignores a stored (possibly stale) row Total", () => {
    const values = {
      [fgFieldLabel(1, "defectQty")]: "2",
      [fgFieldLabel(1, "total")]: "5",
      [fgFieldLabel(2, "defectQty")]: "4",
      [fgFieldLabel(3, "total")]: "7",
    };
    assert.equal(fgTotalFromValues(values), 6);
  });

  it("recalculates every row Total and both Overall Totals from Defect Quantity", () => {
    const totals = recalculateDefectTotals({
      [fgFieldLabel(1, "defectQty")]: "6",
      [fgFieldLabel(1, "total")]: "3",
      [fgFieldLabel(2, "defectQty")]: "",
      [fgFieldLabel(2, "total")]: "9",
      [ipFieldLabel(1, "defectQty")]: "0",
      [HEADER_FIELD_LABELS.fgOverallTotal]: "999",
    });
    assert.equal(totals[fgFieldLabel(1, "total")], "6");
    assert.equal(totals[fgFieldLabel(2, "total")], "");
    assert.equal(totals[ipFieldLabel(1, "total")], "0");
    assert.equal(totals[HEADER_FIELD_LABELS.fgOverallTotal], "6");
    assert.equal(totals[HEADER_FIELD_LABELS.ipOverallTotal], "");
  });

  it("identifies the server-owned total labels", () => {
    assert.equal(isDefectTotalLabel(fgFieldLabel(3, "total")), true);
    assert.equal(isDefectTotalLabel(ipFieldLabel(12, "total")), true);
    assert.equal(isDefectTotalLabel(HEADER_FIELD_LABELS.fgOverallTotal), true);
    assert.equal(isDefectTotalLabel(HEADER_FIELD_LABELS.ipOverallTotal), true);
    assert.equal(isDefectTotalLabel(fgFieldLabel(3, "defectQty")), false);
  });

  it("never counts IP rows or the stored FG Overall Total", () => {
    const values = {
      [fgFieldLabel(1, "defectQty")]: "1",
      [ipFieldLabel(1, "defectQty")]: "50",
      [HEADER_FIELD_LABELS.fgOverallTotal]: "999",
    };
    assert.equal(fgTotalFromValues(values), 1);
    assert.equal(ipTotalFromValues(values), 50);
  });

  it("ignores negative and non-numeric quantities", () => {
    const values = {
      [fgFieldLabel(1, "defectQty")]: "-3",
      [fgFieldLabel(2, "defectQty")]: "abc",
      [fgFieldLabel(3, "defectQty")]: "2",
    };
    assert.equal(fgTotalFromValues(values), 2);
  });

  it("stores 0 as empty", () => {
    assert.equal(formatDefectCellValue(0), "");
    assert.equal(formatDefectCellValue(7), "7");
  });
});

describe("event eligibility", () => {
  const target = { dayKey: DAY, lineKey: "1", slotLabel: "8:15-9:00" };

  it("counts a keyed, non-cancelled event for the same day, line and slot", () => {
    assert.equal(isEligibleDefectEvent(event(), target), true);
  });

  it("excludes v1 (unkeyed), cancelled, other-day, other-line and other-slot events", () => {
    assert.equal(isEligibleDefectEvent(event({ idempotencyKey: null }), target), false);
    assert.equal(isEligibleDefectEvent(event({ status: "CANCELLED" }), target), false);
    assert.equal(isEligibleDefectEvent(event({ productionDayKey: "2026-10-01" }), target), false);
    assert.equal(isEligibleDefectEvent(event({ productionLineKey: "2" }), target), false);
    assert.equal(isEligibleDefectEvent(event({ slot: "9:00-10:00" }), target), false);
  });

  it("matches the default line by null key", () => {
    assert.equal(
      isEligibleDefectEvent(event({ productionLineKey: null }), { ...target, lineKey: null }),
      true,
    );
  });

  it("sums FG totals of all eligible events in a slot", () => {
    const events = [
      event({ fg: ["3"] }),
      event({ idempotencyKey: "dlr:2", fg: ["2", "1"] }),
      event({ idempotencyKey: "dlr:3", status: "CANCELLED", fg: ["100"] }),
    ];
    assert.equal(sumEligibleFgTotals(events, target), 6);
  });

  it("sums finished goods and in-process quantities, and ignores a cancelled report", () => {
    const events = [
      event({ fg: ["2"], ip: ["2"] }),
      event({ idempotencyKey: "dlr:2", fg: ["1"], ip: ["4"] }),
      event({ idempotencyKey: "dlr:3", status: "CANCELLED", fg: ["9"], ip: ["9"] }),
      event({ idempotencyKey: "dlr:4", slot: "9:00-10:00", fg: ["8"], ip: ["8"] }),
    ];
    assert.equal(sumEligibleDefectTotals(events, target), 9);
    assert.equal(sumEligibleDefectTotals([], target), 0);
  });
});

describe("cutover", () => {
  it("starts the day after the v2 publish production day", () => {
    assert.equal(getCutoverDayKey(new Date("2026-10-02T10:00:00+08:00")), "2026-10-03");
    assert.equal(getCutoverDayKey(new Date("2026-10-03T05:30:00+08:00")), "2026-10-03");
  });

  it("classifies boards on or after the cutover as derived and everything else as legacy", () => {
    assert.equal(isDerivedBoardDay("2026-10-03", "2026-10-03"), true);
    assert.equal(isDerivedBoardDay("2026-10-04", "2026-10-03"), true);
    assert.equal(isDerivedBoardDay("2026-10-02", "2026-10-03"), false);
    assert.equal(isDerivedBoardDay(null, "2026-10-03"), false);
    assert.equal(isDerivedBoardDay("2026-10-04", null), false);
  });

  it("adds days across month ends", () => {
    assert.equal(addDaysToDayKey("2026-10-31", 1), "2026-11-01");
    assert.equal(addDaysToDayKey("2026-03-01", -1), "2026-02-28");
  });
});

describe("shiftForSlot", () => {
  it("maps 17:00-18:00 to the first shift and 18:00-19:00 to the second", () => {
    assert.equal(shiftForSlot("17:00-18:00"), SHIFT_OPTIONS[0].value);
    assert.equal(shiftForSlot("18:00-19:00"), SHIFT_OPTIONS[1].value);
  });
});

describe("slotMoveConfirmation", () => {
  it("names both slots when the hour changes", () => {
    const result = slotMoveConfirmation("8:15-9:00", "18:00-19:00");
    assert.equal(result.required, true);
    assert.match(result.message, /8:15-9:00/);
    assert.match(result.message, /18:00-19:00/);
    assert.match(result.message, /Both hourly defect totals will be recalculated/);
  });

  it("does not ask when the slot is unchanged", () => {
    assert.deepEqual(slotMoveConfirmation("8:15-9:00", "8:15-9:00"), {
      required: false,
      message: "",
    });
  });

});

describe("canonical shared records", () => {
  it("picks one PMB per day and line regardless of creator", () => {
    const rows = [
      candidate({ id: "a", productionLineKey: "1", updatedAt: new Date("2026-10-02T08:00:00+08:00") }),
      candidate({ id: "b", productionLineKey: "1", updatedAt: new Date("2026-10-02T09:00:00+08:00") }),
      candidate({ id: "c", productionLineKey: "2" }),
    ];
    assert.equal(pickCanonicalBoard(rows, DAY, "1")?.id, "b");
    assert.equal(pickCanonicalBoard(rows, DAY, "2")?.id, "c");
    assert.equal(pickCanonicalBoard(rows, DAY, null), null);
    assert.deepEqual(
      selectCanonicalBoardsByLine(rows, DAY)
        .map((r) => r.id)
        .sort(),
      ["b", "c"],
    );
  });

  it("prefers keyed over legacy and ACTIVE over ARCHIVED", () => {
    const legacy = candidate({
      id: "legacy",
      productionDayKey: null,
      values: [row("Date", DAY)],
      updatedAt: new Date("2026-10-02T12:00:00+08:00"),
    });
    const archived = candidate({
      id: "archived",
      lifecycleStatus: "ARCHIVED",
      updatedAt: new Date("2026-10-02T11:00:00+08:00"),
    });
    const active = candidate({ id: "active" });
    assert.equal(pickCanonicalBoard([legacy, archived, active], DAY, null)?.id, "active");
    assert.equal(pickCanonicalBoard([legacy, archived], DAY, null)?.id, "archived");
    assert.equal(pickCanonicalBoard([legacy], DAY, null)?.id, "legacy");
  });

  it("picks one PCR per day: keyed first, then latest updated", () => {
    const rows = [
      candidate({ id: "legacy", productionDayKey: null, values: [row("Date", DAY)] }),
      candidate({ id: "k1", productionLineKey: "1", updatedAt: new Date("2026-10-02T08:00:00+08:00") }),
      candidate({ id: "k2", productionLineKey: "2", updatedAt: new Date("2026-10-02T09:00:00+08:00") }),
      candidate({ id: "other", productionDayKey: "2026-10-01" }),
    ];
    assert.equal(pickCanonicalPcr(rows, DAY)?.id, "k2");
    assert.equal(pickCanonicalPcr([rows[0]!], DAY)?.id, "legacy");
    assert.equal(pickCanonicalPcr([rows[3]!], DAY), null);
  });

  it("picks PCR by day and line without claiming legacy or other lines", () => {
    const rows = [
      candidate({ id: "legacy", productionDayKey: null, values: [row("Date", DAY)] }),
      candidate({ id: "k1", productionLineKey: "1", updatedAt: new Date("2026-10-02T08:00:00+08:00") }),
      candidate({ id: "k2", productionLineKey: "2", updatedAt: new Date("2026-10-02T09:00:00+08:00") }),
      candidate({
        id: "alias",
        productionLineKey: "LINE 1",
        updatedAt: new Date("2026-10-02T10:00:00+08:00"),
      }),
    ];
    assert.equal(pickCanonicalPcrForLine(rows, DAY, "2")?.id, "k2");
    assert.equal(pickCanonicalPcrForLine([rows[0]!, rows[1]!], DAY, "1")?.id, "k1");
    assert.equal(pickCanonicalPcrForLine([rows[0]!], DAY, "1"), null);
    // Ambiguous distinct raw keys for the same canonical line → null
    assert.equal(pickCanonicalPcrForLine([rows[1]!, rows[3]!], DAY, "1"), null);
  });
});

describe("parseDefectQuantity", () => {
  it("accepts whole numbers and normalizes leading zeros", () => {
    assert.deepEqual(parseDefectQuantity("0"), { ok: true, value: "0" });
    assert.deepEqual(parseDefectQuantity("7"), { ok: true, value: "7" });
    assert.deepEqual(parseDefectQuantity("007"), { ok: true, value: "7" });
    assert.deepEqual(parseDefectQuantity(" 12 "), { ok: true, value: "12" });
    assert.deepEqual(parseDefectQuantity(String(Number.MAX_SAFE_INTEGER)), {
      ok: true,
      value: String(Number.MAX_SAFE_INTEGER),
    });
  });

  it("treats blank as no entry", () => {
    assert.deepEqual(parseDefectQuantity(""), { ok: true, value: "" });
    assert.deepEqual(parseDefectQuantity("   "), { ok: true, value: "" });
  });

  it("rejects decimals, hex, exponents, signs, internal whitespace, unsafe integers and non-strings", () => {
    for (const raw of [
      "1.5",
      "1.",
      ".5",
      "0x10",
      "1e3",
      "1E3",
      "-1",
      "+1",
      "1 000",
      "1\t2",
      "Infinity",
      "NaN",
      "abc",
      "１２",
      "9007199254740992",
      "99999999999999999999",
    ]) {
      assert.deepEqual(parseDefectQuantity(raw), { ok: false }, raw);
    }
    for (const raw of [3, null, undefined, {}, ["1"], true]) {
      assert.deepEqual(parseDefectQuantity(raw), { ok: false }, String(raw));
    }
  });

  it("identifies Defect Quantity labels only (not Totals)", () => {
    assert.equal(isDefectQuantityLabel(fgFieldLabel(1, "defectQty")), true);
    assert.equal(isDefectQuantityLabel(ipFieldLabel(3, "defectQty")), true);
    assert.equal(isDefectQuantityLabel(fgFieldLabel(1, "total")), false);
    assert.equal(isDefectQuantityLabel(HEADER_FIELD_LABELS.fgOverallTotal), false);
  });
});

describe("isValidLineKey", () => {
  it("accepts the default line and simple line codes", () => {
    for (const key of [null, "1", "L2", "Line 3", "A-1", "B_2", "C.3", "x".repeat(32)]) {
      assert.equal(isValidLineKey(key), true, String(key));
    }
  });

  it("rejects unsafe or malformed line codes", () => {
    for (const key of ["", " 1", "1 ", "-1", "1-", "a/b", "a\nb", "<script>", "Línea", "x".repeat(33)]) {
      assert.equal(isValidLineKey(key), false, JSON.stringify(key));
    }
  });
});

describe("selectDlrV2Anchor", () => {
  const v = (versionNumber: number, publishedAt: string | null, v2: boolean) => ({
    versionNumber,
    publishedAt: publishedAt ? new Date(publishedAt) : null,
    fields: v2 ? [{ label: DLR_V2_FIELD_LABELS.reportedAt }, { label: DLR_V2_FIELD_LABELS.pmbSlot }] : [],
  });

  it("returns null until a published version carries the v2 marker", () => {
    assert.equal(selectDlrV2Anchor([]), null);
    assert.equal(selectDlrV2Anchor([v(1, "2026-01-01T00:00:00Z", false)]), null);
    assert.equal(selectDlrV2Anchor([v(1, "2026-01-01T00:00:00Z", false), v(2, null, true)]), null);
  });

  it("anchors to the first v2 version, not the latest", () => {
    const anchor = selectDlrV2Anchor([
      v(4, "2026-10-20T00:00:00Z", true),
      v(1, "2026-01-01T00:00:00Z", false),
      v(2, "2026-10-01T02:00:00Z", true),
      v(3, "2026-10-10T00:00:00Z", false),
    ]);
    assert.equal(anchor?.firstV2.versionNumber, 2);
    assert.equal(anchor?.latest.versionNumber, 4);
    assert.equal(getCutoverDayKey(anchor!.firstV2.publishedAt), "2026-10-02");
  });

  it("keeps the anchor when the latest version drops the v2 fields", () => {
    const anchor = selectDlrV2Anchor([
      v(1, "2026-01-01T00:00:00Z", false),
      v(2, "2026-10-01T02:00:00Z", true),
      v(3, "2026-10-10T00:00:00Z", false),
    ]);
    assert.equal(anchor?.firstV2.versionNumber, 2);
    assert.equal(anchor?.latest.versionNumber, 3);
  });
});
