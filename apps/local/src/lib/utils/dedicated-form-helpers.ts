import { z } from "zod";

/** Shared field ref shape used by dedicated form hooks / renderers. */
export type FormFieldRef = {
  id: string;
  label: string;
};

/**
 * Empty → `""` (forms treat blank number inputs as empty string).
 * Non-numeric → `""`. Otherwise returns the number.
 */
export function preprocessOptionalNumber(val: unknown): number | "" {
  if (val === "" || val === null || val === undefined) return "";
  const num = Number(val);
  return Number.isNaN(num) ? "" : num;
}

/** Optional number that may be blank (`""`). Allows negatives (e.g. Management Board deltas). */
export const optionalNumberAllowNegative = z.preprocess(
  preprocessOptionalNumber,
  z.union([z.number(), z.literal("")]).optional(),
);

/** Optional non-negative number or blank (`""`). */
export const optionalNumberNonNegative = z.preprocess(
  preprocessOptionalNumber,
  z.union([z.number().min(0, "Value cannot be negative"), z.literal("")]).optional(),
);

export function preprocessRequiredNumber(val: unknown): number | undefined {
  if (val === "" || val === null || val === undefined) return undefined;
  const num = Number(val);
  return Number.isNaN(num) ? undefined : num;
}
