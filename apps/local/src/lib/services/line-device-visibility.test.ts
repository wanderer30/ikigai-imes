import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { visibleLineDevice, type LineDeviceRow } from "./line-device-visibility";

const row = (overrides: Partial<LineDeviceRow>): LineDeviceRow => ({
  deviceCode: "PI-01",
  name: "Line 1 counter",
  isActive: true,
  lastSeenAt: new Date("2026-10-02T01:00:00Z"),
  lineCode: "1",
  ownerUserId: "owner",
  ...overrides,
});

describe("visibleLineDevice", () => {
  const devices = [
    row({ deviceCode: "PI-OLD", name: "Spare", lastSeenAt: new Date("2026-10-01T01:00:00Z") }),
    row({}),
    row({ deviceCode: "PI-OFF", name: "Retired", isActive: false, lastSeenAt: new Date("2026-10-02T02:00:00Z") }),
    row({ deviceCode: "PI-02", name: "Line 2 counter", lineCode: " 2 " }),
  ];

  it("shows a standard user the line's counter name, status and last seen, without the device code", () => {
    const device = visibleLineDevice(devices, "1", { userId: "someone", isAdmin: false });
    assert.deepEqual(device, {
      deviceCode: null,
      name: "Line 1 counter",
      isActive: true,
      lastSeenAt: "2026-10-02T01:00:00.000Z",
      otherDeviceCount: 2,
    });
  });

  it("shows the device code to the owner and to administrators", () => {
    assert.equal(visibleLineDevice(devices, "1", { userId: "owner", isAdmin: false })?.deviceCode, "PI-01");
    assert.equal(visibleLineDevice(devices, "1", { userId: "admin", isAdmin: true })?.deviceCode, "PI-01");
  });

  it("matches line codes the same way as line selection and never exposes other fields", () => {
    const device = visibleLineDevice(devices, "2", { userId: "x", isAdmin: false });
    assert.equal(device?.name, "Line 2 counter");
    assert.deepEqual(Object.keys(device!).sort(), [
      "deviceCode",
      "isActive",
      "lastSeenAt",
      "name",
      "otherDeviceCount",
    ]);
  });

  it("returns null when no counter is registered on the line", () => {
    assert.equal(visibleLineDevice(devices, "9", { userId: "x", isAdmin: true }), null);
    assert.equal(visibleLineDevice(devices, null, { userId: "x", isAdmin: true }), null);
  });
});
