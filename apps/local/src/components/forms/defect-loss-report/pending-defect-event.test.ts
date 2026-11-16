import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  clearPendingDefectEvent,
  defectLossDraftStorageKey,
  formatReportedAt,
  formatReportedTime,
  readPendingDefectEvent,
  writePendingDefectEvent,
  type PendingDefectEvent,
} from "./pending-defect-event";

const FORM_ID = "form-dlr";

const event: PendingDefectEvent = {
  capture: {
    reportId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    reportedAt: "2026-10-02T14:05:31+08:00",
    productionDayKey: "2026-10-02",
    slotLabel: "14:00-15:00",
    shift: "Morning Shift (1st)",
    lineKey: "1",
  },
  captureToken: "abc",
  values: { partName: "Bracket" },
};

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const globalWithStorage = globalThis as { localStorage?: unknown };

describe("pending defect event storage", () => {
  beforeEach(() => {
    globalWithStorage.localStorage = memoryStorage();
  });
  afterEach(() => {
    delete globalWithStorage.localStorage;
  });

  it("round-trips a pending event under the draft key", () => {
    assert.equal(writePendingDefectEvent(FORM_ID, event), true);
    assert.deepEqual(readPendingDefectEvent(FORM_ID), event);
    clearPendingDefectEvent(FORM_ID);
    assert.equal(readPendingDefectEvent(FORM_ID), null);
  });

  it("ignores a plain pre-v2 draft and corrupt JSON", () => {
    const storage = globalWithStorage.localStorage as ReturnType<typeof memoryStorage>;
    storage.setItem(defectLossDraftStorageKey(FORM_ID), JSON.stringify({ partName: "x" }));
    assert.equal(readPendingDefectEvent(FORM_ID), null);
    storage.setItem(defectLossDraftStorageKey(FORM_ID), "{not json");
    assert.equal(readPendingDefectEvent(FORM_ID), null);
  });

  it("fails soft when storage is unavailable", () => {
    delete globalWithStorage.localStorage;
    assert.equal(readPendingDefectEvent(FORM_ID), null);
    assert.equal(writePendingDefectEvent(FORM_ID, event), false);
    assert.doesNotThrow(() => clearPendingDefectEvent(FORM_ID));
  });
});

describe("reported-at formatting", () => {
  it("shows Manila wall time from the captured ISO string", () => {
    assert.equal(formatReportedAt(event.capture.reportedAt), "2026-10-02 14:05");
    assert.equal(formatReportedTime(event.capture.reportedAt), "14:05");
  });
});
