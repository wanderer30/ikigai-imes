import { DEFAULT_LINE_LABEL } from "@/lib/assembly/shared-records";
import {
  canonicalProductionLineKey,
  standardAssemblyLineLabel,
  toStandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";

export { canonicalProductionLineKey } from "@/lib/assembly/standard-assembly-lines";

/**
 * Dashboard wording for a stored line key. Grouping uses
 * {@link canonicalProductionLineKey}; this label is display-only.
 * Standard keys 1–3 always show as Assembly Line N. A null line is
 * Assembly Line 1 unless a stored key "1" is also present, in which case
 * the null line stays "Default line" (historical only).
 */
export function dashboardLineLabel(
  lineKey: string | null | undefined,
  presentKeys: Iterable<string | null | undefined> = [],
): string {
  const key = canonicalProductionLineKey(lineKey);
  const present = new Set<string | null>();
  for (const raw of presentKeys) present.add(canonicalProductionLineKey(raw));
  present.add(key);

  if (key === null) {
    return present.has("1") ? DEFAULT_LINE_LABEL : "Assembly Line 1";
  }
  if (toStandardAssemblyLineKey(key)) return standardAssemblyLineLabel(key);
  if (/^\d+$/.test(key)) return `Assembly Line ${key}`;
  return key;
}

/** Counter footer and overlay: device code plus the dashboard line name. */
export function counterLineText(
  deviceCode: string,
  lineCode: string | null | undefined,
  presentKeys: Iterable<string | null | undefined> = [],
): string {
  return `${deviceCode} · ${dashboardLineLabel(lineCode, presentKeys)}`;
}
