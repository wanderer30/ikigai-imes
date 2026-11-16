import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  QuantityValidationError,
  WHOLE_QUANTITY_MESSAGE,
  normalizeWholeQuantityText,
  parseWholeQuantity,
  readLiveQuantity,
  readStoredQuantity,
  requireWholeQuantityText,
  sumLiveQuantities,
  wholeQuantityField,
} from "./whole-quantity";

const INVALID_TEXT = [
  "1.5",
  "1.",
  ".5",
  "1.0",
  "-1",
  "+1",
  "5-",
  "--",
  "e",
  "1e3",
  "1E3",
  "0x10",
  "0b1",
  "1 000",
  "1\t2",
  "1,000",
  "Infinity",
  "NaN",
  "abc",
  "１２",
  "9007199254740992",
  "99999999999999999999",
];

describe("parseWholeQuantity", () => {
  it("accepts whole-number text, trimming and normalizing leading zeros", () => {
    assert.deepEqual(parseWholeQuantity("0"), { ok: true, value: 0 });
    assert.deepEqual(parseWholeQuantity("007"), { ok: true, value: 7 });
    assert.deepEqual(parseWholeQuantity(" 12 "), { ok: true, value: 12 });
    assert.deepEqual(parseWholeQuantity(String(Number.MAX_SAFE_INTEGER)), {
      ok: true,
      value: Number.MAX_SAFE_INTEGER,
    });
  });

  it("treats blank as no entry", () => {
    for (const raw of ["", "   ", null, undefined]) {
      assert.deepEqual(parseWholeQuantity(raw), { ok: true, value: "" }, String(raw));
    }
  });

  it("rejects decimals, signs, scientific notation, hex and other text before conversion", () => {
    for (const raw of INVALID_TEXT) assert.deepEqual(parseWholeQuantity(raw), { ok: false }, raw);
  });

  it("accepts safe non-negative integer numbers and rejects other numbers and types", () => {
    assert.deepEqual(parseWholeQuantity(5), { ok: true, value: 5 });
    assert.deepEqual(parseWholeQuantity(-0), { ok: true, value: 0 });
    for (const raw of [1.5, -1, Number.NaN, Infinity, 2 ** 53, true, {}, ["1"]]) {
      assert.deepEqual(parseWholeQuantity(raw), { ok: false }, String(raw));
    }
  });
});

describe("server helpers", () => {
  it("normalizes stored text and returns null for invalid input", () => {
    assert.equal(normalizeWholeQuantityText("007"), "7");
    assert.equal(normalizeWholeQuantityText(""), "");
    assert.equal(normalizeWholeQuantityText("1e3"), null);
  });

  it("requireWholeQuantityText throws a QuantityValidationError with the given message", () => {
    assert.equal(requireWholeQuantityText(" 42 ", "bad"), "42");
    assert.throws(() => requireWholeQuantityText("0x10", "bad qty"), (error: unknown) => {
      assert.ok(error instanceof QuantityValidationError);
      assert.equal((error as Error).message, "bad qty");
      return true;
    });
  });

  it("readStoredQuantity reads digits only; blank and invalid stored text read as 0", () => {
    assert.equal(readStoredQuantity("12"), 12);
    assert.equal(readStoredQuantity(""), 0);
    assert.equal(readStoredQuantity(null), 0);
    for (const raw of ["1.5", "-3", "1e3", "0x10", "abc"]) assert.equal(readStoredQuantity(raw), 0, raw);
  });
});

describe("readLiveQuantity", () => {
  it("reads a count or blank, and null for text that is not a whole number", () => {
    assert.equal(readLiveQuantity("007"), 7);
    assert.equal(readLiveQuantity(12), 12);
    assert.equal(readLiveQuantity(""), "");
    assert.equal(readLiveQuantity("  "), "");
    assert.equal(readLiveQuantity(undefined), "");
    for (const raw of [...INVALID_TEXT, 1.5, -1]) assert.equal(readLiveQuantity(raw), null, String(raw));
  });
});

describe("sumLiveQuantities", () => {
  it("adds whole numbers and treats blanks as 0", () => {
    assert.equal(sumLiveQuantities(["007", 3, "", undefined]), 10);
    assert.equal(sumLiveQuantities([]), 0);
    assert.equal(sumLiveQuantities(["", ""]), 0);
  });

  it("is blank while any entry is not a whole number", () => {
    for (const raw of ["1.5", "+1", "5-", "abc", "1e3", 1.5]) {
      assert.equal(sumLiveQuantities([10, raw, 5]), "", String(raw));
    }
  });
});

describe("wholeQuantityField", () => {
  it("parses form input to a number or blank", () => {
    assert.deepEqual(wholeQuantityField.safeParse("007"), { success: true, data: 7 });
    assert.deepEqual(wholeQuantityField.safeParse(12), { success: true, data: 12 });
    assert.deepEqual(wholeQuantityField.safeParse(""), { success: true, data: "" });
  });

  it("rejects invalid input with a single readable message", () => {
    for (const raw of [...INVALID_TEXT, 1.5, -1]) {
      const result = wholeQuantityField.safeParse(raw);
      assert.equal(result.success, false, String(raw));
      assert.deepEqual(
        result.error?.issues.map((i) => i.message),
        [WHOLE_QUANTITY_MESSAGE],
        String(raw),
      );
    }
  });
});
