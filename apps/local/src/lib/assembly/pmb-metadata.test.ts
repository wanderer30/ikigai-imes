import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  metadataFromBoardValues,
  missingRequiredMetadataMessage,
  resolveAssemblyMetadata,
  storedMetadataEntries,
  DLR_STORED_METADATA,
  PCR_STORED_METADATA,
} from "@/lib/assembly/pmb-metadata";

const board = metadataFromBoardValues([
  { label: "Process", value: "Assembly" },
  { label: "Line No.", value: "1" },
  { label: "Part Name", value: "Bracket" },
  { label: "Part No.", value: "BR-100" },
  { label: "Model", value: "M1" },
]);

describe("PMB metadata resolution", () => {
  it("copies Process, Line No., Part Name, and Part No. from the board", () => {
    const resolved = resolveAssemblyMetadata({ board });
    assert.deepEqual(resolved.applied, {
      process: "Assembly",
      lineNo: "1",
      partName: "Bracket",
      partNo: "BR-100",
    });
    assert.equal(resolved.message, null);
    assert.deepEqual(resolved.unresolved, []);
  });

  it("uses the board for this day and line, not another board's values", () => {
    const other = metadataFromBoardValues([
      { label: "Process", value: "Paint" },
      { label: "Line No.", value: "2" },
      { label: "Part Name", value: "Cover" },
      { label: "Part No.", value: "CV-9" },
    ]);
    assert.equal(resolveAssemblyMetadata({ board }).applied.partName, "Bracket");
    assert.equal(resolveAssemblyMetadata({ board: other }).applied.partName, "Cover");
    assert.notEqual(
      resolveAssemblyMetadata({ board }).applied.partNo,
      resolveAssemblyMetadata({ board: other }).applied.partNo,
    );
  });

  it("keeps historical values when the board is missing and does not blank them", () => {
    const existing = {
      process: "Assembly",
      lineNo: "1",
      partName: "Bracket",
      partNo: "BR-100",
    };
    const resolved = resolveAssemblyMetadata({ board: null, existing });
    assert.deepEqual(resolved.applied, existing);
    assert.equal(resolved.boardFound, false);
    assert.match(resolved.message ?? "", /saved Process, Line No., Part Name, and Part No. were kept/);
  });

  it("keeps a historical value when that board field is blank", () => {
    const partial = metadataFromBoardValues([
      { label: "Process", value: " " },
      { label: "Line No.", value: "1" },
      { label: "Part Name", value: "" },
      { label: "Part No.", value: "BR-100" },
    ]);
    const resolved = resolveAssemblyMetadata({
      board: partial,
      existing: { process: "Assembly", partName: "Bracket", partNo: "OLD", lineNo: "9" },
    });
    assert.equal(resolved.applied.process, "Assembly");
    assert.equal(resolved.applied.partName, "Bracket");
    assert.equal(resolved.applied.partNo, "BR-100");
    assert.equal(resolved.applied.lineNo, "1");
    assert.match(resolved.message ?? "", /Process, Part Name/);
  });

  it("names the missing required fields instead of saving blanks", () => {
    const missing = resolveAssemblyMetadata({ board: null });
    const message = missingRequiredMetadataMessage(
      missing,
      storedMetadataEntries(DLR_STORED_METADATA, new Set(["Part Name", "Part Number", "Line No."])),
    );
    assert.match(message ?? "", /No Production Management Board/);
    assert.match(message ?? "", /Part Name/);
    assert.match(message ?? "", /Part Number/);
    assert.match(message ?? "", /Line No/);

    const blankName = resolveAssemblyMetadata({
      board: metadataFromBoardValues([
        { label: "Process", value: "Assembly" },
        { label: "Line No.", value: "1" },
        { label: "Part Name", value: "" },
        { label: "Part No.", value: "BR-100" },
      ]),
    });
    assert.equal(
      missingRequiredMetadataMessage(blankName, [
        { key: "partName", label: "Part Name", required: true },
        { key: "partNo", label: "Part Number", required: true },
      ]),
      "Part Name is blank on the Production Management Board for this production day and line.",
    );
  });

  it("fills a blank Line No. from the line association and does not replace a saved one", () => {
    const partial = metadataFromBoardValues([
      { label: "Process", value: "Assembly" },
      { label: "Part Name", value: "Bracket" },
      { label: "Part No.", value: "BR-100" },
    ]);
    const filled = resolveAssemblyMetadata({ board: partial, lineFallback: "Default line" });
    assert.equal(filled.applied.lineNo, "Default line");
    assert.deepEqual(filled.unresolved, []);
    const saved = resolveAssemblyMetadata({
      board: partial,
      existing: { lineNo: "Line 9" },
      lineFallback: "Default line",
    });
    assert.equal(saved.applied.lineNo, "Line 9");
  });

  it("stores Part Name and Part No. on a PCR; Process and Line No. stay display-only", () => {
    const resolved = resolveAssemblyMetadata({ board });
    const stored = Object.entries(PCR_STORED_METADATA).map(([key, label]) => [
      label,
      resolved.applied[key as keyof typeof resolved.applied],
    ]);
    assert.deepEqual(stored, [
      ["Part Name", "Bracket"],
      ["Part Number", "BR-100"],
    ]);
    assert.equal(PCR_STORED_METADATA.process, undefined);
    assert.equal(PCR_STORED_METADATA.lineNo, undefined);
    assert.equal(DLR_STORED_METADATA.process, undefined);
    assert.equal(DLR_STORED_METADATA.lineNo, "Line No.");
  });
});
