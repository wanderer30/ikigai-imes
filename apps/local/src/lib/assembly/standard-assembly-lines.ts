import { normalizeLineKey, type AvailableLine } from "@/lib/assembly/shared-records";

/** Raised when multiple stored line keys canonicalize to the same assembly line. */
export class DuplicateCanonicalLineError extends Error {
  constructor(
    readonly lineKey: string,
    readonly rawKeys: string[],
    message?: string,
  ) {
    super(
      message ??
        `Multiple Production Management Boards map to Assembly Line ${lineKey} (${rawKeys.join(", ")}). Review them manually before continuing.`,
    );
    this.name = "DuplicateCanonicalLineError";
  }
}

/** Canonical short keys persisted on FormSubmission.productionLineKey and Device.lineCode. */
export const STANDARD_ASSEMBLY_LINE_KEYS = ["1", "2", "3"] as const;

export type StandardAssemblyLineKey = (typeof STANDARD_ASSEMBLY_LINE_KEYS)[number];

export type StandardAssemblyLine = {
  lineKey: StandardAssemblyLineKey;
  label: string;
};

/** Fixed plant lines in display order. */
export const STANDARD_ASSEMBLY_LINES: readonly StandardAssemblyLine[] = [
  { lineKey: "1", label: "Assembly Line 1" },
  { lineKey: "2", label: "Assembly Line 2" },
  { lineKey: "3", label: "Assembly Line 3" },
] as const;

const STANDARD_KEY_SET = new Set<string>(STANDARD_ASSEMBLY_LINE_KEYS);

/**
 * Collapse naming variants that represent the same plant line:
 * `"1"`, `"LINE 1"`, and `"Assembly Line 1"` → `"1"`.
 * Unrelated codes (e.g. `LINE-AH4`, `Test Line 1`) are left unchanged.
 */
export function canonicalProductionLineKey(
  lineKey: string | null | undefined,
): string | null {
  const key = normalizeLineKey(lineKey);
  if (key === null) return null;
  const assembly = /^Assembly Line\s+(\d+)$/i.exec(key);
  if (assembly) return assembly[1]!;
  const line = /^LINE\s+(\d+)$/i.exec(key);
  if (line) return line[1]!;
  if (/^\d+$/.test(key)) return key;
  return key;
}

/** True when the key is one of the three standard short keys after canonicalization. */
export function isStandardAssemblyLineKey(
  lineKey: string | null | undefined,
): lineKey is StandardAssemblyLineKey {
  const canonical = canonicalProductionLineKey(lineKey);
  return canonical !== null && STANDARD_KEY_SET.has(canonical);
}

/** Persistable short key, or null when the value is not a standard assembly line. */
export function toStandardAssemblyLineKey(
  lineKey: string | null | undefined,
): StandardAssemblyLineKey | null {
  const canonical = canonicalProductionLineKey(lineKey);
  if (canonical !== null && STANDARD_KEY_SET.has(canonical)) {
    return canonical as StandardAssemblyLineKey;
  }
  return null;
}

/** UI label for a standard key; falls back to the raw key / Default for non-standard. */
export function standardAssemblyLineLabel(lineKey: string | null | undefined): string {
  const standard = toStandardAssemblyLineKey(lineKey);
  if (standard) {
    return STANDARD_ASSEMBLY_LINES.find((line) => line.lineKey === standard)!.label;
  }
  const key = normalizeLineKey(lineKey);
  return key ?? "Default line";
}

/** Selector options: always the three standard lines (hasBoard filled by caller when known). */
export function standardAvailableLines(
  boardKeys: Iterable<string | null | undefined> = [],
): AvailableLine[] {
  const present = new Set<string>();
  for (const raw of boardKeys) {
    const standard = toStandardAssemblyLineKey(raw);
    if (standard) present.add(standard);
  }
  return STANDARD_ASSEMBLY_LINES.map((line): AvailableLine => ({
    lineKey: line.lineKey,
    hasBoard: present.has(line.lineKey),
    sources: present.has(line.lineKey) ? ["pmb"] : [],
  }));
}

/**
 * Groups rows by canonical standard key. Returns keys that have more than one
 * distinct stored productionLineKey (ambiguous duplicate identities).
 */
export function findDuplicateCanonicalLineKeys(
  rows: Array<{ productionLineKey?: string | null }>,
): StandardAssemblyLineKey[] {
  const byCanonical = new Map<string, Set<string>>();
  for (const row of rows) {
    const standard = toStandardAssemblyLineKey(row.productionLineKey);
    if (!standard) continue;
    const raw = normalizeLineKey(row.productionLineKey) ?? "";
    const set = byCanonical.get(standard) ?? new Set();
    set.add(raw);
    byCanonical.set(standard, set);
  }
  return STANDARD_ASSEMBLY_LINE_KEYS.filter((key) => (byCanonical.get(key)?.size ?? 0) > 1);
}

/** True when two keys refer to the same standard line (or both match after canonicalize). */
export function standardLineKeysMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const ca = canonicalProductionLineKey(a);
  const cb = canonicalProductionLineKey(b);
  if (ca === null && cb === null) return true;
  if (ca === null || cb === null) return false;
  if (STANDARD_KEY_SET.has(ca) || STANDARD_KEY_SET.has(cb)) {
    return ca === cb;
  }
  return ca === cb;
}
