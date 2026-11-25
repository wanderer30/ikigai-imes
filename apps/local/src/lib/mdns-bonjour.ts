import path from "node:path";

export type BonjourLike = {
  publish: (options: {
    name: string;
    type: string;
    port: number;
    protocol?: string;
    host?: string;
    disableIPv6?: boolean;
    txt?: Record<string, string>;
  }) => { stop: () => void };
  destroy: () => void;
};

export type BonjourConstructor = new (opts?: {
  interface?: string;
}) => BonjourLike;

function isConstructor(value: unknown): value is BonjourConstructor {
  return typeof value === "function";
}

/**
 * bonjour-service is CJS `export = Bonjour` / `module.exports = Bonjour`.
 * Next webpack turns `const { Bonjour } = await import("bonjour-service")`
 * into a split chunk whose binding is the module namespace, not the class
 * (`TypeError: b is not a constructor` in standalone).
 */
export function resolveBonjourConstructor(loaded: unknown): BonjourConstructor {
  if (isConstructor(loaded)) return loaded;

  if (loaded && typeof loaded === "object") {
    const record = loaded as Record<string, unknown>;
    const nested =
      record.default && typeof record.default === "object"
        ? (record.default as Record<string, unknown>)
        : null;
    const candidates: unknown[] = [
      record.Bonjour,
      record.default,
      nested?.Bonjour,
      nested?.default,
    ];
    for (const candidate of candidates) {
      if (isConstructor(candidate)) return candidate;
    }
  }

  throw new TypeError(
    "bonjour-service export is not a constructor (CJS export= / ESM interop)",
  );
}

type NodeRequireLike = (id: string) => unknown;

type NodeModuleBuiltin = {
  createRequire: (filename: string) => NodeRequireLike;
};

/**
 * Obtain Node's CJS require without a static `import { createRequire } from
 * "node:module"`. Next webpack drops that named import in the instrumentation
 * server chunk (`void 0`), which threw `TypeError: (void 0) is not a function`
 * in the packaged client.
 *
 * Use `process.getBuiltinModule("module").createRequire` — verified to work in
 * the packaged Node 22 CommonJS runtime. Do not use `Function("return require")()`:
 * `require` is module-local, not global, so that path throws ReferenceError.
 */
function resolveNodeRequire(): NodeRequireLike {
  const nodeModule = (
    process as NodeJS.Process & {
      getBuiltinModule?: (id: string) => NodeModuleBuiltin | undefined;
    }
  ).getBuiltinModule?.("module");

  if (typeof nodeModule?.createRequire !== "function") {
    throw new TypeError("Unable to obtain Node.js require for bonjour-service");
  }

  return nodeModule.createRequire(path.join(process.cwd(), "package.json"));
}

/**
 * Load via Node CJS require from the running app directory so standalone
 * uses app/node_modules and webpack cannot ESM-interop the constructor away.
 */
export function loadBonjourConstructor(): BonjourConstructor {
  return resolveBonjourConstructor(resolveNodeRequire()("bonjour-service"));
}
