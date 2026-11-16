import { z } from "zod";

/**
 * Physical product counts (produced, planned, defective units) are non-negative
 * whole numbers. One rule for client schemas and server services; calculated
 * values (differences, rates, percentages) and times are not counts.
 */

export const WHOLE_QUANTITY_MESSAGE = "Enter a whole number (0 or more)";

export type WholeQuantity = number | "";

export class QuantityValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuantityValidationError";
  }
}

/** `"Label" must be a whole number ...` for server errors that name the field. */
export function wholeQuantityLabelMessage(label: string): string {
  return `"${label}" must be a whole number (0 or more), without decimals, signs or spaces.`;
}

/**
 * Blank (`""`, null, undefined, whitespace) → `""`. Text: ASCII digits only after
 * trimming ("007" → 7), checked before conversion so "1e3", "0x10", "1.0" and "-1"
 * are rejected rather than coerced. Numbers: safe integers ≥ 0. Anything else fails.
 */
export function parseWholeQuantity(raw: unknown): { ok: true; value: WholeQuantity } | { ok: false } {
  if (raw === "" || raw === null || raw === undefined) return { ok: true, value: "" };
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 0 ? { ok: true, value: raw === 0 ? 0 : raw } : { ok: false };
  }
  if (typeof raw !== "string") return { ok: false };
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: "" };
  if (!/^\d+$/.test(trimmed)) return { ok: false };
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? { ok: true, value: n } : { ok: false };
}

/** Stored-text form of a submitted count: `""` for blank, normalized digits ("007" → "7"), or null if invalid. */
export function normalizeWholeQuantityText(raw: unknown): string | null {
  const parsed = parseWholeQuantity(raw);
  if (!parsed.ok) return null;
  return parsed.value === "" ? "" : String(parsed.value);
}

/** Normalized stored text, or throws `QuantityValidationError` with `message`. */
export function requireWholeQuantityText(raw: unknown, message: string): string {
  const text = normalizeWholeQuantityText(raw);
  if (text === null) throw new QuantityValidationError(message);
  return text;
}

/** A stored count read for arithmetic: digits only, anything else (blank or invalid) reads as 0. */
export function readStoredQuantity(value: string | null | undefined): number {
  const parsed = parseWholeQuantity(value ?? "");
  return parsed.ok && parsed.value !== "" ? parsed.value : 0;
}

/**
 * A form quantity read for a live display (sums, differences, totals): the count,
 * `""` for blank, or null while the text is not a whole number, so derived values
 * can be blanked instead of calculated from an invalid entry.
 */
export function readLiveQuantity(raw: unknown): number | "" | null {
  const parsed = parseWholeQuantity(raw);
  return parsed.ok ? parsed.value : null;
}

/** Live total of form quantities: blanks count as 0; `""` while any entry is not a whole number. */
export function sumLiveQuantities(values: readonly unknown[]): number | "" {
  let total = 0;
  for (const raw of values) {
    const qty = readLiveQuantity(raw);
    if (qty === null) return "";
    if (qty !== "") total += qty;
  }
  return total;
}

/** Optional whole-number count for client form schemas: number, or blank (`""`). */
export const wholeQuantityField = z.preprocess((raw, ctx) => {
  const parsed = parseWholeQuantity(raw);
  if (parsed.ok) return parsed.value;
  ctx.addIssue({ code: "custom", message: WHOLE_QUANTITY_MESSAGE });
  return "";
}, z.union([z.number(), z.literal("")]).optional());
