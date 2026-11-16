import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DLR_V2_MARKER_FIELD } from "../../src/lib/constants/defect-loss-report";
import { buildDefectLossReportV2Fields } from "./defect-loss-report-fields";
import { createPublishedDlrVersion, type DlrSeedTx } from "./dlr-version-publish";

function recordingTx() {
  const calls: Array<{ op: string; data: Record<string, unknown> }> = [];
  const tx = {
    formVersion: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        calls.push({ op: "formVersion.create", data });
        return { id: "v-new" };
      },
      update: async ({ data }: { data: Record<string, unknown> }) => {
        calls.push({ op: "formVersion.update", data });
        return { id: "v-new" };
      },
    },
    formField: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        calls.push({ op: "formField.create", data });
        return { id: `f-${calls.length}` };
      },
    },
  };
  return { tx: tx as unknown as DlrSeedTx, calls };
}

describe("DLR seed publication order (no database)", () => {
  it("creates the version unpublished, adds every field, then publishes", async () => {
    const { tx, calls } = recordingTx();
    const fields = buildDefectLossReportV2Fields();
    const publishedAt = new Date("2026-10-01T10:00:00+08:00");

    await createPublishedDlrVersion(tx, { formId: "dlr", versionNumber: 2, fields, publishedAt });

    assert.equal(calls[0]?.op, "formVersion.create");
    assert.equal(calls[0]?.data.publishedAt, null);
    const last = calls[calls.length - 1]!;
    assert.equal(last.op, "formVersion.update");
    assert.equal(last.data.publishedAt, publishedAt);

    const fieldCalls = calls.slice(1, -1);
    assert.ok(fieldCalls.every((c) => c.op === "formField.create"));
    assert.equal(fieldCalls.length, fields.length);
    assert.ok(fieldCalls.some((c) => c.data.label === DLR_V2_MARKER_FIELD));
    assert.ok(fieldCalls.every((c) => c.data.formVersionId === "v-new"));
  });

  it("never publishes when a field create fails", async () => {
    const { tx, calls } = recordingTx();
    let n = 0;
    (tx.formField as unknown as { create: () => Promise<never> }).create = async () => {
      if (++n === 5) throw new Error("boom");
      return {} as never;
    };
    await assert.rejects(
      createPublishedDlrVersion(tx, {
        formId: "dlr",
        versionNumber: 2,
        fields: buildDefectLossReportV2Fields(),
        publishedAt: new Date(),
      }),
      /boom/,
    );
    assert.ok(!calls.some((c) => c.op === "formVersion.update"));
  });
});
