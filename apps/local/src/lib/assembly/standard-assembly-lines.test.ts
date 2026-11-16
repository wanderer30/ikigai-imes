import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STANDARD_ASSEMBLY_LINES,
  STANDARD_ASSEMBLY_LINE_KEYS,
  canonicalProductionLineKey,
  findDuplicateCanonicalLineKeys,
  isStandardAssemblyLineKey,
  standardAssemblyLineLabel,
  standardAvailableLines,
  standardLineKeysMatch,
  toStandardAssemblyLineKey,
} from "./standard-assembly-lines";

describe("standard assembly lines", () => {
  it("exposes exactly three keys in order", () => {
    assert.deepEqual([...STANDARD_ASSEMBLY_LINE_KEYS], ["1", "2", "3"]);
    assert.deepEqual(
      STANDARD_ASSEMBLY_LINES.map((line) => [line.lineKey, line.label]),
      [
        ["1", "Assembly Line 1"],
        ["2", "Assembly Line 2"],
        ["3", "Assembly Line 3"],
      ],
    );
  });

  it("canonicalizes naming variants to short keys", () => {
    assert.equal(canonicalProductionLineKey("1"), "1");
    assert.equal(canonicalProductionLineKey("LINE 1"), "1");
    assert.equal(canonicalProductionLineKey("Assembly Line 1"), "1");
    assert.equal(toStandardAssemblyLineKey("assembly line 2"), "2");
    assert.equal(isStandardAssemblyLineKey("3"), true);
    assert.equal(isStandardAssemblyLineKey("LINE-AH4"), false);
    assert.equal(isStandardAssemblyLineKey("Test Line 1"), false);
    assert.equal(isStandardAssemblyLineKey(null), false);
  });

  it("labels standard keys for the UI", () => {
    assert.equal(standardAssemblyLineLabel("1"), "Assembly Line 1");
    assert.equal(standardAssemblyLineLabel("LINE 2"), "Assembly Line 2");
    assert.equal(standardAssemblyLineLabel("LINE-AH4"), "LINE-AH4");
  });

  it("builds selector options for the three lines only", () => {
    const lines = standardAvailableLines(["1", "Assembly Line 3"]);
    assert.deepEqual(
      lines.map((line) => [line.lineKey, line.hasBoard]),
      [
        ["1", true],
        ["2", false],
        ["3", true],
      ],
    );
  });

  it("detects duplicate canonical identities without merging them", () => {
    assert.deepEqual(
      findDuplicateCanonicalLineKeys([
        { productionLineKey: "1" },
        { productionLineKey: "Assembly Line 1" },
        { productionLineKey: "2" },
      ]),
      ["1"],
    );
  });

  it("matches standard aliases", () => {
    assert.equal(standardLineKeysMatch("1", "Assembly Line 1"), true);
    assert.equal(standardLineKeysMatch("1", "2"), false);
    assert.equal(standardLineKeysMatch("LINE-AH4", "LINE-AH4"), true);
  });
});
