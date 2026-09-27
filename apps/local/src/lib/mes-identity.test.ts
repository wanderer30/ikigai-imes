import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MES_APP_TXT,
  MES_MDNS_PROTOCOL,
  MES_MDNS_SERVICE_TYPE,
  MES_PRODUCT_ID,
  buildMdnsTxtRecords,
  getMesHttpPort,
  getMesIdentity,
  isMdnsDisabled,
  resolveMesInstanceName,
  sanitizeInstanceLabel,
} from "./mes-identity";

const FINGERPRINT_A = "abcdef0123456789deadbeefcafebabe";
const FINGERPRINT_B = "99999999999999999999999999999999";

describe("mes-identity", () => {
  it("uses a dedicated _ikigai-mes._tcp service type (not http)", () => {
    assert.equal(MES_MDNS_SERVICE_TYPE, "ikigai-mes");
    assert.equal(MES_MDNS_PROTOCOL, "tcp");
    assert.notEqual(MES_MDNS_SERVICE_TYPE, "http");
  });

  it("sanitizes instance labels to DNS-safe lowercase", () => {
    assert.equal(sanitizeInstanceLabel("STANLEY 01"), "stanley-01");
    assert.equal(sanitizeInstanceLabel("  --Foo_Bar--  "), "foo-bar");
  });

  it("prefers MES_INSTANCE over slug and fingerprint", () => {
    const env = {
      MES_INSTANCE: "line-a",
      MES_HOSTNAME_SLUG: "stanley-01",
      MES_MDNS_NAME: "mes-server",
    };
    assert.equal(resolveMesInstanceName(env, FINGERPRINT_A), "line-a");
  });

  it("uses MES_MDNS_NAME when MES_INSTANCE is unset (legacy override)", () => {
    const env = { MES_MDNS_NAME: "Custom Name", MES_HOSTNAME_SLUG: "ignored" };
    assert.equal(resolveMesInstanceName(env, FINGERPRINT_A), "custom-name");
  });

  it("composes slug + fingerprint prefix so two installs do not share mes-server", () => {
    const env = { MES_HOSTNAME_SLUG: "stanley-01" };
    const name = resolveMesInstanceName(env, FINGERPRINT_A);
    assert.equal(name, "stanley-01-abcdef012345");
    assert.notEqual(name, "mes-server");
    assert.equal(
      resolveMesInstanceName(env, FINGERPRINT_B),
      "stanley-01-999999999999",
    );
  });

  it("is deterministic for the same env + fingerprint", () => {
    const env = { MES_HOSTNAME_SLUG: "acme" };
    assert.equal(
      resolveMesInstanceName(env, FINGERPRINT_A),
      resolveMesInstanceName(env, FINGERPRINT_A),
    );
  });

  it("falls back to mes-<fingerprint> when no slug is set", () => {
    assert.equal(
      resolveMesInstanceName({}, FINGERPRINT_A),
      "mes-abcdef012345",
    );
  });

  it("reads PORT for identity TXT and defaults to 3000", () => {
    assert.equal(getMesHttpPort({}), 3000);
    assert.equal(getMesHttpPort({ PORT: "3000" }), 3000);
    assert.equal(getMesHttpPort({ PORT: "4000" }), 4000);
    assert.equal(getMesHttpPort({ PORT: "nope" }), 3000);
  });

  it("advertises TXT product/app/instance/port and no secrets", () => {
    const env = {
      MES_HOSTNAME_SLUG: "stanley-01",
      PORT: "3000",
      AUTH_SECRET: "super-secret",
      DATABASE_URL: "mysql://root:rootpass@localhost/db",
      DEVICE_TOKEN: "pi-demo-token-change-me",
    };
    const txt = buildMdnsTxtRecords(env, FINGERPRINT_A);
    assert.deepEqual(Object.keys(txt).sort(), [
      "app",
      "instance",
      "port",
      "product",
    ]);
    assert.equal(txt.product, MES_PRODUCT_ID);
    assert.equal(txt.app, MES_APP_TXT);
    assert.equal(txt.instance, "stanley-01-abcdef012345");
    assert.equal(txt.port, "3000");
    const blob = JSON.stringify(txt);
    assert.equal(blob.includes("super-secret"), false);
    assert.equal(blob.includes("rootpass"), false);
    assert.equal(blob.includes("pi-demo-token"), false);
  });

  it("TXT port matches the configured MES port", () => {
    const txt = buildMdnsTxtRecords({ PORT: "4123" }, FINGERPRINT_A);
    assert.equal(txt.port, "4123");
    assert.equal(txt.port, String(getMesHttpPort({ PORT: "4123" })));
  });

  it("identity payload is only product + instance", () => {
    const identity = getMesIdentity(
      { MES_HOSTNAME_SLUG: "stanley-01" },
      FINGERPRINT_A,
    );
    assert.deepEqual(Object.keys(identity).sort(), ["instance", "product"]);
    assert.equal(identity.product, "ikigai-mes");
    assert.equal(identity.instance, "stanley-01-abcdef012345");
  });

  it("disables mDNS only when MES_MDNS_DISABLE=1", () => {
    assert.equal(isMdnsDisabled({}), false);
    assert.equal(isMdnsDisabled({ MES_MDNS_DISABLE: "0" }), false);
    assert.equal(isMdnsDisabled({ MES_MDNS_DISABLE: "true" }), false);
    assert.equal(isMdnsDisabled({ MES_MDNS_DISABLE: "1" }), true);
  });
});
