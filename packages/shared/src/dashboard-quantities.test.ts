import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getProductionDayKey,
  getProductionWallClock,
  manilaWallTimeToUtcDate,
} from "./dashboard-quantities";

describe("production day Asia/Manila", () => {
  it("maps 05:59 Asia/Manila to the previous production day", () => {
    const at = new Date("2026-09-19T05:59:00+08:00");
    assert.equal(getProductionDayKey(at), "2026-09-18");
    const wall = getProductionWallClock(at);
    assert.equal(wall.hour, 5);
    assert.equal(wall.minute, 59);
  });

  it("maps 06:00 Asia/Manila to the current production day", () => {
    const at = new Date("2026-09-19T06:00:00+08:00");
    assert.equal(getProductionDayKey(at), "2026-09-19");
  });

  it("maps 08:30 Asia/Manila to production day 2026-09-19", () => {
    const at = new Date("2026-09-19T08:30:00+08:00");
    assert.equal(getProductionDayKey(at), "2026-09-19");
    const wall = getProductionWallClock(at);
    assert.equal(wall.hour, 8);
    assert.equal(wall.minute, 30);
    assert.equal(wall.day, 19);
  });

  it("maps 23:59 Asia/Manila to the same production day", () => {
    const at = new Date("2026-09-19T23:59:00+08:00");
    assert.equal(getProductionDayKey(at), "2026-09-19");
  });

  it("keeps +08:00 wall clock when interpreted from a UTC-facing instant", () => {
    // Same instant as 08:30+08:00, written as UTC.
    const at = new Date("2026-09-19T00:30:00.000Z");
    assert.equal(getProductionDayKey(at), "2026-09-19");
    const wall = getProductionWallClock(at);
    assert.equal(wall.hour, 8);
    assert.equal(wall.minute, 30);
  });

  it("manilaWallTimeToUtcDate round-trips wall clock", () => {
    const utc = manilaWallTimeToUtcDate(2026, 9, 19, 8, 30, 0, 0);
    assert.equal(utc.toISOString(), "2026-09-19T00:30:00.000Z");
    assert.equal(getProductionDayKey(utc), "2026-09-19");
  });
});
