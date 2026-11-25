import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEVICE_ONLINE_WINDOW_MS,
  devicePresenceLabel,
  devicePresenceStatus,
} from "./device-presence";

describe("devicePresenceStatus", () => {
  const now = new Date("2026-11-25T08:00:00.000Z");

  it("never_connected when lastSeenAt is null", () => {
    assert.equal(devicePresenceStatus(null, now), "never_connected");
    assert.equal(devicePresenceStatus(undefined, now), "never_connected");
    assert.equal(devicePresenceLabel("never_connected"), "Never connected");
  });

  it("online at the 90-second boundary (inclusive)", () => {
    const atBoundary = new Date(now.getTime() - DEVICE_ONLINE_WINDOW_MS);
    assert.equal(devicePresenceStatus(atBoundary, now), "online");
    assert.equal(devicePresenceLabel("online"), "Online");

    const justInside = new Date(now.getTime() - DEVICE_ONLINE_WINDOW_MS + 1);
    assert.equal(devicePresenceStatus(justInside, now), "online");
  });

  it("offline when older than 90 seconds", () => {
    const justOutside = new Date(now.getTime() - DEVICE_ONLINE_WINDOW_MS - 1);
    assert.equal(devicePresenceStatus(justOutside, now), "offline");
    assert.equal(devicePresenceLabel("offline"), "Offline");
  });

  it("online for a fresh lastSeenAt", () => {
    assert.equal(devicePresenceStatus(now, now), "online");
    assert.equal(
      devicePresenceStatus(new Date(now.getTime() - 30_000), now),
      "online",
    );
  });
});
