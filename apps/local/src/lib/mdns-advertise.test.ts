import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  MDNS_WATCH_INTERVAL_MS,
  beginMdnsAdvertisement,
  buildMdnsAdvertiseConfig,
  shouldRepublish,
  startMesMdnsAdvertise,
  stopMesMdnsAdvertise,
  type MdnsAdvertiseSettings,
} from "./mdns-advertise";

const FINGERPRINT = "abcdef0123456789deadbeefcafebabe";
const SRC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("mdns-advertise config", () => {
  it("does not advertise when MES_MDNS_DISABLE=1", () => {
    const config = buildMdnsAdvertiseConfig(
      { MES_MDNS_DISABLE: "1", MES_HOSTNAME_SLUG: "stanley-01" },
      "192.168.1.10",
      FINGERPRINT,
    );
    assert.equal(config.disabled, true);
  });

  it("advertises _ikigai-mes._tcp on the configured port and LAN IPv4", () => {
    const config = buildMdnsAdvertiseConfig(
      { MES_HOSTNAME_SLUG: "stanley-01", PORT: "3000" },
      "192.168.254.106",
      FINGERPRINT,
    );
    assert.equal(config.disabled, false);
    if (config.disabled) return;
    assert.equal(config.type, "ikigai-mes");
    assert.equal(config.protocol, "tcp");
    assert.equal(config.port, 3000);
    assert.equal(config.lanIPv4, "192.168.254.106");
    assert.equal(config.name, "stanley-01-abcdef012345");
    assert.equal(config.txt.product, "ikigai-mes");
    assert.equal(config.txt.app, "mes-digital-paperwork");
    assert.equal(config.txt.instance, config.name);
    assert.equal(config.txt.port, "3000");
  });

  it("uses a unique instance name rather than global mes-server", () => {
    const a = buildMdnsAdvertiseConfig(
      { MES_HOSTNAME_SLUG: "stanley-01" },
      "10.0.0.5",
      FINGERPRINT,
    );
    const b = buildMdnsAdvertiseConfig(
      { MES_HOSTNAME_SLUG: "stanley-01" },
      "10.0.0.5",
      "ffffffffffffffffffffffffffffffff",
    );
    assert.equal(a.disabled, false);
    assert.equal(b.disabled, false);
    if (a.disabled || b.disabled) return;
    assert.notEqual(a.name, "mes-server");
    assert.notEqual(a.name, b.name);
  });
});

describe("packaged Next instrumentation bootstrap", () => {
  it("lives at src/instrumentation.ts where Next 15.5 production collect looks (src/app/..)", () => {
    const hook = readFileSync(path.join(SRC_DIR, "instrumentation.ts"), "utf8");
    assert.match(hook, /export async function register/);
    assert.match(hook, /startMesMdnsAdvertise/);
    assert.match(hook, /NEXT_RUNTIME === "nodejs"/);
  });

  it("republishes only when the LAN address changes to a different address", () => {
    assert.equal(shouldRepublish("192.168.254.104", "192.168.254.104"), false);
    assert.equal(shouldRepublish("192.168.254.104", null), false);
    assert.equal(shouldRepublish("192.168.254.104", "192.168.0.100"), true);
    assert.equal(shouldRepublish(null, "192.168.0.100"), true);
  });

  it("keeps one watcher, one advertisement, and the original service identity", () => {
    const config = buildMdnsAdvertiseConfig(
      { MES_HOSTNAME_SLUG: "stanley-01", PORT: "3000" },
      "192.168.254.104",
      FINGERPRINT,
    );
    assert.equal(config.disabled, false);
    if (config.disabled) return;

    let address = config.lanIPv4;
    const published: MdnsAdvertiseSettings[] = [];
    const stopped: string[] = [];
    let scheduled = null as (() => void) | null;
    let intervalMs = 0;
    let clears = 0;

    const deps = {
      readLanIPv4: () => address,
      publish: (settings: MdnsAdvertiseSettings) => {
        published.push(settings);
        return {
          stop() {
            stopped.push(settings.lanIPv4 ?? "unbound");
          },
        };
      },
      schedule: (fn: () => void, ms: number) => {
        assert.equal(scheduled, null);
        scheduled = fn;
        intervalMs = ms;
        return () => {
          clears += 1;
          scheduled = null;
        };
      },
    };

    try {
      const started = beginMdnsAdvertisement(config, deps);
      assert.equal(started.ok, true);
      assert.equal(started.status, "started");
      assert.equal(published.length, 1);
      assert.equal(published[0].name, config.name);
      assert.equal(published[0].port, 3000);
      assert.deepEqual(published[0].txt, config.txt);
      assert.equal(intervalMs, MDNS_WATCH_INTERVAL_MS);
      assert.equal(scheduled === null, false);

      const again = beginMdnsAdvertisement(config, deps);
      assert.equal(again.status, "already-running");
      assert.equal(published.length, 1);
      assert.equal(clears, 0);

      address = "192.168.254.104";
      scheduled?.();
      assert.equal(published.length, 1);

      address = null;
      scheduled?.();
      assert.equal(published.length, 1);
      assert.equal(stopped.length, 0);

      address = "192.168.0.100";
      scheduled?.();
      assert.deepEqual(stopped, ["192.168.254.104"]);
      assert.equal(published.length, 2);
      assert.equal(published[1].lanIPv4, "192.168.0.100");
      assert.equal(published[1].name, config.name);
      assert.deepEqual(published[1].txt, config.txt);
      assert.equal(published[1].port, config.port);
      assert.equal(scheduled === null, false);

      stopMesMdnsAdvertise();
      assert.equal(clears, 1);
      assert.deepEqual(stopped, ["192.168.254.104", "192.168.0.100"]);
      stopMesMdnsAdvertise();
      assert.equal(clears, 1);
    } finally {
      stopMesMdnsAdvertise();
    }
  });

  it("startMesMdnsAdvertise is the bootstrap and skips publish when disabled", async () => {
    const previous = process.env.MES_MDNS_DISABLE;
    process.env.MES_MDNS_DISABLE = "1";
    try {
      const result = await startMesMdnsAdvertise();
      assert.equal(result.ok, true);
      assert.equal(result.status, "disabled");
      assert.match(result.detail, /MES_MDNS_DISABLE/);
    } finally {
      if (previous === undefined) delete process.env.MES_MDNS_DISABLE;
      else process.env.MES_MDNS_DISABLE = previous;
    }
  });
});
