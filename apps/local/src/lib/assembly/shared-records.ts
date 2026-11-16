import { FormStatus, type PrismaClient } from "@prisma/client";
import {
  DATE_FIELD_LABELS,
  getProductionDayKey,
  isSubmissionForProductionDay,
} from "@mes/shared";
import {
  DLR_V2_FIELD_LABELS,
  DLR_V2_MARKER_FIELD,
  FG_ROWS,
  HEADER_FIELD_LABELS as DLR_LABELS,
  IP_ROWS,
  SHIFT_OPTIONS,
  fgFieldLabel,
  ipFieldLabel,
} from "@/lib/constants/defect-loss-report";
import {
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
} from "@/lib/constants/management-board";
import { normalizeWholeQuantityText, readStoredQuantity } from "@/lib/quantities/whole-quantity";

export const DEFAULT_LINE_LABEL = "Default line";

type ValueRow = { value: string | null; field: { label: string } };

/** Trim a line code; empty or missing is the default (single-line) board. Same mapping the Pi path uses. */
export function normalizeLineKey(lineCode?: string | null): string | null {
  if (lineCode == null) return null;
  const trimmed = lineCode.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Collapse naming variants for comparison: `"1"`, `"LINE 1"`, and
 * `"Assembly Line 1"` share an identity. Kept here (not imported from
 * standard-assembly-lines) to avoid a circular module dependency.
 */
function canonicalKeyForMatch(lineKey: string | null | undefined): string | null {
  const key = normalizeLineKey(lineKey);
  if (key === null) return null;
  const assembly = /^Assembly Line\s+(\d+)$/i.exec(key);
  if (assembly) return assembly[1]!;
  const line = /^LINE\s+(\d+)$/i.exec(key);
  if (line) return line[1]!;
  if (/^\d+$/.test(key)) return key;
  return key;
}

/** True when two line codes refer to the same production line after canonicalization. */
export function lineKeysMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  return canonicalKeyForMatch(a) === canonicalKeyForMatch(b);
}

export function formatLineLabel(lineKey: string | null | undefined): string {
  return normalizeLineKey(lineKey) ?? DEFAULT_LINE_LABEL;
}

/** Numeric-aware order with the default line last. */
export function compareLineKeys(a: string | null, b: string | null): number {
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export const LINE_KEY_MAX_LENGTH = 32;
const LINE_KEY_RE = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]*[A-Za-z0-9])?$/;

export const INVALID_LINE_KEY_MESSAGE = `Line No. must be up to ${LINE_KEY_MAX_LENGTH} letters, digits, spaces, dots, dashes or underscores, starting and ending with a letter or digit.`;

/** Format check for a new (administrator-created) line; the default line (null) is always valid. */
export function isValidLineKey(lineKey: string | null): boolean {
  if (lineKey === null) return true;
  return lineKey.length <= LINE_KEY_MAX_LENGTH && LINE_KEY_RE.test(lineKey);
}

// ---------------------------------------------------------------------------
// Production-day arithmetic and cutover
// ---------------------------------------------------------------------------

export function addDaysToDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return date.toISOString().slice(0, 10);
}

/** First production day whose PMB Defective Qty is derived from DLR v2 events. */
export function getCutoverDayKey(v2PublishedAt: Date): string {
  return addDaysToDayKey(getProductionDayKey(v2PublishedAt), 1);
}

export type DlrVersionCandidate = {
  versionNumber: number;
  publishedAt: Date | null;
  fields: Array<{ label: string }>;
};

/**
 * The cutover is anchored to the first published DLR version carrying the v2
 * marker; a later version without it does not move or cancel the cutover.
 */
export function selectDlrV2Anchor<T extends DlrVersionCandidate>(
  versions: T[],
): { firstV2: T & { publishedAt: Date }; latest: T & { publishedAt: Date } } | null {
  const published = versions.filter(
    (v): v is T & { publishedAt: Date } => v.publishedAt instanceof Date,
  );
  const firstV2 = [...published]
    .filter((v) => v.fields.some((f) => f.label === DLR_V2_MARKER_FIELD))
    .sort((a, b) => a.versionNumber - b.versionNumber)[0];
  const latest = [...published].sort((a, b) => b.versionNumber - a.versionNumber)[0];
  if (!firstV2 || !latest) return null;
  return { firstV2, latest };
}

/** Derived boards are keyed on or after the cutover day; everything else (including unkeyed rows) is legacy. */
export function isDerivedBoardDay(
  boardDayKey: string | null | undefined,
  cutoverDayKey: string | null | undefined,
): boolean {
  if (!boardDayKey || !cutoverDayKey) return false;
  return boardDayKey >= cutoverDayKey;
}

// ---------------------------------------------------------------------------
// DLR quantities
// ---------------------------------------------------------------------------

type LabelLookup = (label: string) => string | null | undefined;

function toLookup(values: Record<string, string | null | undefined> | ValueRow[]): LabelLookup {
  if (Array.isArray(values)) {
    const map = new Map<string, string | null>();
    for (const row of values) map.set(row.field.label, row.value);
    return (label) => map.get(label);
  }
  return (label) => values[label];
}

export const DEFECT_QUANTITY_MESSAGE =
  "Defect quantities must be whole numbers (0 or more), without decimals, signs or spaces.";

/**
 * Strict parser for a submitted DLR Defect Quantity: blank is no entry (`""`),
 * otherwise ASCII digits only, up to Number.MAX_SAFE_INTEGER, normalized ("007" → "7").
 */
export function parseDefectQuantity(raw: unknown): { ok: true; value: string } | { ok: false } {
  if (typeof raw !== "string") return { ok: false };
  const value = normalizeWholeQuantityText(raw);
  return value === null ? { ok: false } : { ok: true, value };
}

/** Row Defect Quantity labels (FG n / IP n); Totals are derived, never parsed from input. */
export function isDefectQuantityLabel(label: string): boolean {
  return /^(FG|IP) \d+ Defect Quantity$/.test(label);
}

function rowQuantity(defectQty: string | null | undefined): number {
  return readStoredQuantity(defectQty);
}

/** Sum of FG Defect Quantity. Stored row Totals, IP rows and the FG Overall Total are never read. */
export function fgTotalFromValues(
  values: Record<string, string | null | undefined> | ValueRow[],
): number {
  const get = toLookup(values);
  let total = 0;
  for (let n = 1; n <= FG_ROWS; n++) total += rowQuantity(get(fgFieldLabel(n, "defectQty")));
  return total;
}

/** Sum of IP Defect Quantity. Stored row Totals and the IP Overall Total are never read. */
export function ipTotalFromValues(
  values: Record<string, string | null | undefined> | ValueRow[],
): number {
  const get = toLookup(values);
  let total = 0;
  for (let n = 1; n <= IP_ROWS; n++) total += rowQuantity(get(ipFieldLabel(n, "defectQty")));
  return total;
}

/** Row Total and Overall Total labels: always derived from Defect Quantity, never taken from a client. */
export function isDefectTotalLabel(label: string): boolean {
  return (
    label === DLR_LABELS.fgOverallTotal ||
    label === DLR_LABELS.ipOverallTotal ||
    /^(FG|IP) \d+ Total$/.test(label)
  );
}

/** Every row Total (= its Defect Quantity, blank when blank) plus both Overall Totals. */
export function recalculateDefectTotals(
  values: Record<string, string | null | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const rowTotalFor = (raw: string | null | undefined) =>
    (raw ?? "").trim() === "" ? "" : String(rowQuantity(raw));
  for (let n = 1; n <= FG_ROWS; n++) {
    out[fgFieldLabel(n, "total")] = rowTotalFor(values[fgFieldLabel(n, "defectQty")]);
  }
  for (let n = 1; n <= IP_ROWS; n++) {
    out[ipFieldLabel(n, "total")] = rowTotalFor(values[ipFieldLabel(n, "defectQty")]);
  }
  out[DLR_LABELS.fgOverallTotal] = formatDefectCellValue(fgTotalFromValues(values));
  out[DLR_LABELS.ipOverallTotal] = formatDefectCellValue(ipTotalFromValues(values));
  return out;
}

export type ShiftOptionValue = (typeof SHIFT_OPTIONS)[number]["value"];

/** Hour labels from the Production Management Board shift schedule. */
export const PRODUCTION_SLOT_LABELS: readonly string[] = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS];

export function isProductionSlot(slotLabel: string): boolean {
  return PRODUCTION_SLOT_LABELS.includes(slotLabel);
}

export function shiftForSlot(slotLabel: string): ShiftOptionValue {
  return (SHIFT_1_SLOTS as readonly string[]).includes(slotLabel)
    ? SHIFT_OPTIONS[0].value
    : SHIFT_OPTIONS[1].value;
}

/** Confirmation copy for moving a saved defect report to another production slot. */
export function slotMoveConfirmation(
  originalSlot: string,
  destinationSlot: string,
): { required: boolean; message: string } {
  if (originalSlot === destinationSlot) return { required: false, message: "" };
  return {
    required: true,
    message: `Move this defect report from ${originalSlot} to ${destinationSlot}? Both hourly defect totals will be recalculated.`,
  };
}

export type DefectEventCandidate = {
  idempotencyKey: string | null;
  productionDayKey: string | null;
  productionLineKey: string | null;
  status: string;
  values: ValueRow[];
};

/** A DLR counts toward a PMB slot only when it is a keyed v2 event for that day, line and slot and is not cancelled. */
export function isEligibleDefectEvent(
  event: DefectEventCandidate,
  target: { dayKey: string; lineKey: string | null; slotLabel: string },
): boolean {
  if (!event.idempotencyKey) return false;
  if (event.status === "CANCELLED") return false;
  if (event.productionDayKey !== target.dayKey) return false;
  if (!lineKeysMatch(event.productionLineKey, target.lineKey)) return false;
  const slot = event.values.find((v) => v.field.label === DLR_V2_FIELD_LABELS.pmbSlot)?.value;
  return (slot ?? "").trim() === target.slotLabel;
}

/** Finished-goods portion of one slot. The hourly PMB cell uses {@link sumEligibleDefectTotals}. */
export function sumEligibleFgTotals(
  events: DefectEventCandidate[],
  target: { dayKey: string; lineKey: string | null; slotLabel: string },
): number {
  let total = 0;
  for (const event of events) {
    if (isEligibleDefectEvent(event, target)) total += fgTotalFromValues(event.values);
  }
  return total;
}

/**
 * One slot's Defective Qty: finished-goods plus in-process quantities on eligible reports.
 * Cancelled reports and a typed board value are not included.
 */
export function sumEligibleDefectTotals(
  events: DefectEventCandidate[],
  target: { dayKey: string; lineKey: string | null; slotLabel: string },
): number {
  let total = 0;
  for (const event of events) {
    if (!isEligibleDefectEvent(event, target)) continue;
    total += fgTotalFromValues(event.values) + ipTotalFromValues(event.values);
  }
  return total;
}

/** Stored cell value: 0 is stored as empty. */
export function formatDefectCellValue(total: number): string {
  return total > 0 ? String(total) : "";
}

// ---------------------------------------------------------------------------
// Canonical shared records
// ---------------------------------------------------------------------------

export type CanonicalCandidate = {
  id: string;
  productionDayKey: string | null;
  productionLineKey?: string | null;
  lifecycleStatus?: string | null;
  createdAt: Date;
  updatedAt?: Date;
  values: ValueRow[];
  /** Only set during duplicate reconciliation: the board already received Pi counts. */
  hasPiEvents?: boolean;
};

/** "keyed" rows carry the day key; "legacy" rows (no key) match by Date / createdAt. */
export function candidateKindForDay(
  row: Pick<CanonicalCandidate, "productionDayKey" | "values" | "createdAt">,
  dayKey: string,
): "keyed" | "legacy" | null {
  if (row.productionDayKey) return row.productionDayKey === dayKey ? "keyed" : null;
  return isSubmissionForProductionDay(row.values, row.createdAt, dayKey) ? "legacy" : null;
}

function timeOf(row: CanonicalCandidate): number {
  return (row.updatedAt ?? row.createdAt).getTime();
}

/** PMB preference: keyed over legacy, ACTIVE over ARCHIVED, Pi events (reconciliation only), latest updatedAt. */
export function compareBoardPreference(
  a: CanonicalCandidate,
  b: CanonicalCandidate,
  dayKey: string,
): number {
  const keyedA = candidateKindForDay(a, dayKey) === "keyed" ? 1 : 0;
  const keyedB = candidateKindForDay(b, dayKey) === "keyed" ? 1 : 0;
  if (keyedA !== keyedB) return keyedB - keyedA;
  const activeA = a.lifecycleStatus === "ARCHIVED" ? 0 : 1;
  const activeB = b.lifecycleStatus === "ARCHIVED" ? 0 : 1;
  if (activeA !== activeB) return activeB - activeA;
  const piA = a.hasPiEvents ? 1 : 0;
  const piB = b.hasPiEvents ? 1 : 0;
  if (piA !== piB) return piB - piA;
  const time = timeOf(b) - timeOf(a);
  if (time !== 0) return time;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Canonical PMB for (day, line), across all creators. */
export function pickCanonicalBoard<T extends CanonicalCandidate>(
  rows: T[],
  dayKey: string,
  lineKey: string | null,
): T | null {
  const candidates = rows.filter(
    (row) =>
      lineKeysMatch(row.productionLineKey, lineKey) && candidateKindForDay(row, dayKey) !== null,
  );
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => compareBoardPreference(a, b, dayKey))[0]!;
}

/** One canonical PMB per line for `dayKey` (grouped by canonical line identity). */
export function selectCanonicalBoardsByLine<T extends CanonicalCandidate>(
  rows: T[],
  dayKey: string,
): T[] {
  const byLine = new Map<string, T[]>();
  for (const row of rows) {
    if (candidateKindForDay(row, dayKey) === null) continue;
    const key = canonicalKeyForMatch(row.productionLineKey) ?? "";
    const group = byLine.get(key) ?? [];
    group.push(row);
    byLine.set(key, group);
  }
  return [...byLine.values()].flatMap((group) => {
    // Distinct stored keys for the same canonical identity are ambiguous — omit both.
    if (distinctRawLineKeys(group).length > 1) return [];
    return [[...group].sort((a, b) => compareBoardPreference(a, b, dayKey))[0]!];
  });
}

/**
 * Distinct stored productionLineKey values among candidates that share one
 * canonical identity. Size &gt; 1 means ambiguous duplicates — do not merge.
 */
export function distinctRawLineKeys<T extends { productionLineKey?: string | null }>(
  rows: T[],
): string[] {
  const keys = new Set<string>();
  for (const row of rows) {
    keys.add(normalizeLineKey(row.productionLineKey) ?? "");
  }
  return [...keys];
}

/** Canonical PCR for a production day: keyed over legacy, then latest updatedAt. */
export function pickCanonicalPcr<T extends CanonicalCandidate>(rows: T[], dayKey: string): T | null {
  const candidates = rows.filter((row) => candidateKindForDay(row, dayKey) !== null);
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const keyedA = candidateKindForDay(a, dayKey) === "keyed" ? 1 : 0;
    const keyedB = candidateKindForDay(b, dayKey) === "keyed" ? 1 : 0;
    if (keyedA !== keyedB) return keyedB - keyedA;
    return timeOf(b) - timeOf(a);
  })[0]!;
}

/**
 * PCR for (production day, assembly line). Only keyed rows whose
 * productionLineKey canonicalizes to `lineKey` qualify. Legacy / null-line /
 * non-matching keys are never auto-assigned — they stay readable elsewhere.
 * Returns null when ambiguous (multiple distinct raw keys) or none match.
 */
export function pickCanonicalPcrForLine<T extends CanonicalCandidate>(
  rows: T[],
  dayKey: string,
  lineKey: string | null | undefined,
): T | null {
  const target = canonicalKeyForMatch(lineKey);
  if (target === null) return null;
  const candidates = rows.filter((row) => {
    if (candidateKindForDay(row, dayKey) !== "keyed") return false;
    if (row.productionDayKey !== dayKey) return false;
    const rowKey = canonicalKeyForMatch(row.productionLineKey);
    return rowKey !== null && rowKey === target;
  });
  if (candidates.length === 0) return null;
  if (distinctRawLineKeys(candidates).length > 1) return null;
  return [...candidates].sort((a, b) => timeOf(b) - timeOf(a))[0]!;
}

/** True when more than one distinct raw line key maps to the same canonical identity. */
export function hasAmbiguousCanonicalLineIdentity<T extends CanonicalCandidate>(
  rows: T[],
  dayKey: string,
  lineKey: string | null | undefined,
): boolean {
  const target = canonicalKeyForMatch(lineKey);
  if (target === null) return false;
  const candidates = rows.filter(
    (row) =>
      candidateKindForDay(row, dayKey) !== null &&
      canonicalKeyForMatch(row.productionLineKey) === target,
  );
  return distinctRawLineKeys(candidates).length > 1;
}

// ---------------------------------------------------------------------------
// Available production lines
// ---------------------------------------------------------------------------

export type AvailableLineSource = "pmb" | "device";

export type AvailableLine = {
  lineKey: string | null;
  hasBoard: boolean;
  sources: AvailableLineSource[];
};

/** Union of today's canonical PMB lines and active device line codes, normalized, sorted, Default last. */
export function buildAvailableLines(
  boardLineKeys: Array<string | null | undefined>,
  activeDeviceLineCodes: Array<string | null | undefined>,
): AvailableLine[] {
  const byKey = new Map<string, AvailableLine>();
  const add = (raw: string | null | undefined, source: AvailableLineSource) => {
    const lineKey = normalizeLineKey(raw);
    const mapKey = lineKey ?? "\u0000default";
    const entry = byKey.get(mapKey) ?? { lineKey, hasBoard: false, sources: [] };
    if (source === "pmb") entry.hasBoard = true;
    if (!entry.sources.includes(source)) entry.sources.push(source);
    byKey.set(mapKey, entry);
  };
  for (const key of boardLineKeys) add(key, "pmb");
  for (const code of activeDeviceLineCodes) add(code, "device");

  const lines = [...byKey.values()].map((line) => ({
    ...line,
    sources: (["pmb", "device"] as const).filter((s) => line.sources.includes(s)),
  }));
  if (lines.length === 0) return [{ lineKey: null, hasBoard: false, sources: [] }];
  return lines.sort((a, b) => compareLineKeys(a.lineKey, b.lineKey));
}

export type AvailableLinesClient = Pick<PrismaClient, "form" | "formSubmission" | "device">;

/** Only distinct device line codes are read; no other device data is exposed. */
export async function listAvailableLines(
  dayKey: string,
  client: AvailableLinesClient,
): Promise<AvailableLine[]> {
  const form = await client.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  let boardLineKeys: Array<string | null> = [];
  if (form) {
    const rows = await client.formSubmission.findMany({
      where: {
        formVersion: { formId: form.id },
        OR: [{ productionDayKey: dayKey }, { productionDayKey: null }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        productionDayKey: true,
        productionLineKey: true,
        lifecycleStatus: true,
        createdAt: true,
        updatedAt: true,
        values: {
          where: { field: { label: { in: [...DATE_FIELD_LABELS] } } },
          select: { value: true, field: { select: { label: true } } },
        },
      },
    });
    boardLineKeys = selectCanonicalBoardsByLine(rows, dayKey).map((row) =>
      normalizeLineKey(row.productionLineKey),
    );
  }

  const devices = await client.device.findMany({
    where: { isActive: true },
    select: { lineCode: true },
    distinct: ["lineCode"],
  });

  return buildAvailableLines(
    boardLineKeys,
    devices.map((d) => d.lineCode),
  );
}
