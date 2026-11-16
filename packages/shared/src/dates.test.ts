import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatRelativeTime } from "./dates";

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

describe("formatRelativeTime", () => {
  it("measures from the given reference time", () => {
    const now = new Date("2026-09-24T11:20:26Z");
    assert.equal(formatRelativeTime(new Date("2026-09-24T11:12:00Z"), now), rtf.format(-8, "minute"));
    assert.equal(formatRelativeTime(new Date("2026-09-23T22:24:00Z"), now), rtf.format(-13, "hour"));
    assert.equal(formatRelativeTime(new Date("2026-09-24T11:20:12Z"), now.getTime()), rtf.format(-14, "second"));
  });

  it("defaults to the current time", () => {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    assert.equal(formatRelativeTime(fiveMinutesAgo), rtf.format(-5, "minute"));
  });
});
