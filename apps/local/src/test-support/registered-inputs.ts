import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export type RegisteredInput = {
  /** The `register(...)` argument, whitespace-collapsed, e.g. `"planQty"` or a template path. */
  field: string;
  type: string | null;
  inputMode: string | null;
  autoComplete: string | null;
};

function attr(tag: string, name: string): string | null {
  return tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? null;
}

/** The `<input ... />` elements of a TSX file that are registered with react-hook-form. */
export function registeredInputs(filePath: string): RegisteredInput[] {
  const source = readFileSync(filePath, "utf8");
  const inputs: RegisteredInput[] = [];
  for (const [tag] of source.matchAll(/<input\b[\s\S]*?\/>/g)) {
    const field = tag.match(/register\(([\s\S]*?)\)\}/)?.[1];
    if (!field) continue;
    inputs.push({
      field: field.replace(/\s+/g, " ").trim(),
      type: attr(tag, "type"),
      inputMode: attr(tag, "inputMode"),
      autoComplete: attr(tag, "autoComplete"),
    });
  }
  return inputs;
}

/**
 * Whole-number count inputs must be text inputs, so invalid text such as "+1" reaches
 * the form schema instead of being reported by the browser as blank. Only the listed
 * non-count inputs may stay `type="number"`.
 */
export function assertCountInputsAreText(
  filePath: string,
  countFieldMarkers: readonly string[],
  allowedNumberFieldMarkers: readonly string[],
): void {
  const inputs = registeredInputs(filePath);
  for (const marker of countFieldMarkers) {
    const matches = inputs.filter((input) => input.field.includes(marker));
    assert.ok(matches.length > 0, `no registered input for ${marker}`);
    for (const input of matches) {
      assert.deepEqual(
        { type: input.type, inputMode: input.inputMode, autoComplete: input.autoComplete },
        { type: "text", inputMode: "numeric", autoComplete: "off" },
        input.field,
      );
    }
  }
  const numberInputs = inputs.filter((input) => input.type === "number").map((input) => input.field);
  assert.equal(numberInputs.length, allowedNumberFieldMarkers.length, numberInputs.join(", "));
  for (const marker of allowedNumberFieldMarkers) {
    assert.ok(
      numberInputs.some((field) => field.includes(marker)),
      `${marker} should stay a number input (found: ${numberInputs.join(", ")})`,
    );
  }
}
