import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  loadBonjourConstructor,
  resolveBonjourConstructor,
} from "./mdns-bonjour";

class FakeBonjour {
  publish() {
    return { stop() {} };
  }
  destroy() {}
}

function requireBonjourServiceExport(): unknown {
  const nodeModule = (
    process as NodeJS.Process & {
      getBuiltinModule?: (id: string) => {
        createRequire: (filename: string) => (id: string) => unknown;
      };
    }
  ).getBuiltinModule?.("module");

  assert.equal(typeof nodeModule?.createRequire, "function");
  return nodeModule!.createRequire(path.join(process.cwd(), "package.json"))(
    "bonjour-service",
  );
}

describe("resolveBonjourConstructor", () => {
  it("accepts CJS export= (module.exports = Bonjour)", () => {
    assert.equal(resolveBonjourConstructor(FakeBonjour), FakeBonjour);
  });

  it("accepts ESM default interop { default: Bonjour }", () => {
    assert.equal(
      resolveBonjourConstructor({ default: FakeBonjour }),
      FakeBonjour,
    );
  });

  it("accepts named { Bonjour } without using a namespace as constructor", () => {
    assert.equal(
      resolveBonjourConstructor({ Bonjour: FakeBonjour }),
      FakeBonjour,
    );
  });

  it("accepts webpack double-interop { default: { default: Bonjour } }", () => {
    assert.equal(
      resolveBonjourConstructor({ default: { default: FakeBonjour } }),
      FakeBonjour,
    );
  });

  it("rejects the module namespace object that causes 'b is not a constructor'", () => {
    assert.throws(
      () => resolveBonjourConstructor({ __esModule: true }),
      /not a constructor/,
    );
  });
});

describe("loadBonjourConstructor", () => {
  it("loads the real CJS package as a constructable class", () => {
    const Ctor = loadBonjourConstructor();
    assert.equal(typeof Ctor, "function");
    const instance = new Ctor();
    assert.equal(typeof instance.publish, "function");
    assert.equal(typeof instance.destroy, "function");
    instance.destroy();
  });

  it("matches getBuiltinModule createRequire of bonjour-service (export=)", () => {
    const cjs = requireBonjourServiceExport();
    assert.equal(typeof cjs, "function");
    assert.equal(loadBonjourConstructor(), resolveBonjourConstructor(cjs));
  });
});
