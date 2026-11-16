/**
 * Read-only reconciliation report for PMB Defective Qty around the DLR v2 cutover.
 *
 * Performs only SELECT queries: no creates, updates, deletes or audits.
 *
 *   dotenv -e .env.local -e .env -- tsx tools/report-legacy-pmb-defects.ts [--days 14] [--json]
 *
 * Per PMB board in the window it reports the classification (legacy or derived),
 * the stored Defective Qty per slot, and for derived boards the value the
 * projection would compute from eligible v2 DLR events. It also lists days with
 * more than one ACTIVE board for the same line.
 */
import { FormStatus, LifecycleStatus, PrismaClient, SubmissionStatus } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import {
  addDaysToDayKey,
  formatDefectCellValue,
  formatLineLabel,
  getCutoverDayKey,
  isDerivedBoardDay,
  normalizeLineKey,
  selectDlrV2Anchor,
  sumEligibleFgTotals,
} from "../src/lib/assembly/shared-records";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "../src/lib/constants/defect-loss-report";
import {
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "../src/lib/constants/management-board";

const prisma = new PrismaClient();
const ALL_SLOTS: readonly string[] = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS];

function parseArgs(argv: string[]): { days: number; json: boolean } {
  let days = 14;
  const json = argv.includes("--json");
  const index = argv.indexOf("--days");
  if (index >= 0) {
    const n = Number(argv[index + 1]);
    if (Number.isInteger(n) && n > 0 && n <= 365) days = n;
  }
  return { days, json };
}

/** Same anchor as the app's getDlrV2Context: the first published version carrying the v2 marker. */
async function loadV2Cutover(): Promise<string | null> {
  const form = await prisma.form.findFirst({
    where: { name: DEFECT_LOSS_REPORT_FORM_NAME, status: FormStatus.PUBLISHED },
    select: {
      versions: {
        where: { publishedAt: { not: null } },
        select: { versionNumber: true, publishedAt: true, fields: { select: { label: true } } },
      },
    },
  });
  const anchor = selectDlrV2Anchor(form?.versions ?? []);
  return anchor ? getCutoverDayKey(anchor.firstV2.publishedAt) : null;
}

async function main() {
  const { days, json } = parseArgs(process.argv.slice(2));
  const today = getProductionDayKey();
  const fromDay = addDaysToDayKey(today, -(days - 1));
  const cutoverDayKey = await loadV2Cutover();

  const pmbForm = await prisma.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  const dlrForm = await prisma.form.findFirst({
    where: { name: DEFECT_LOSS_REPORT_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  const boards = pmbForm
    ? await prisma.formSubmission.findMany({
        where: {
          formVersion: { formId: pmbForm.id },
          productionDayKey: { gte: fromDay, lte: today },
        },
        orderBy: [{ productionDayKey: "asc" }, { productionLineKey: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          productionDayKey: true,
          productionLineKey: true,
          lifecycleStatus: true,
          createdAt: true,
          updatedAt: true,
          creator: { select: { username: true } },
          values: {
            where: { field: { label: { endsWith: " — Defective Qty" } } },
            select: { value: true, field: { select: { label: true } } },
          },
        },
      })
    : [];
  const legacyUnkeyedCount = pmbForm
    ? await prisma.formSubmission.count({
        where: { formVersion: { formId: pmbForm.id }, productionDayKey: null },
      })
    : 0;

  const events = dlrForm
    ? await prisma.formSubmission.findMany({
        where: {
          formVersion: { formId: dlrForm.id },
          idempotencyKey: { not: null },
          productionDayKey: { gte: fromDay, lte: today },
          status: { not: SubmissionStatus.CANCELLED },
        },
        select: {
          id: true,
          idempotencyKey: true,
          productionDayKey: true,
          productionLineKey: true,
          status: true,
          values: { select: { value: true, field: { select: { label: true } } } },
        },
      })
    : [];

  const boardReports = boards.map((board) => {
    const dayKey = board.productionDayKey ?? "";
    const lineKey = normalizeLineKey(board.productionLineKey);
    const derived = cutoverDayKey ? isDerivedBoardDay(board.productionDayKey, cutoverDayKey) : false;
    const stored = new Map(board.values.map((v) => [v.field.label, (v.value ?? "").trim()]));

    let storedTotal = 0;
    let expectedTotal = 0;
    const mismatchedSlots: Array<{ slot: string; stored: string; expected: string }> = [];
    for (const slot of ALL_SLOTS) {
      const value = stored.get(getSlotFieldLabel(slot, "Defective Qty")) ?? "";
      const n = Number(value);
      if (value !== "" && Number.isFinite(n)) storedTotal += n;
      if (derived) {
        const expected = formatDefectCellValue(
          sumEligibleFgTotals(events, { dayKey, lineKey, slotLabel: slot }),
        );
        expectedTotal += Number(expected || 0);
        if (value !== expected) mismatchedSlots.push({ slot, stored: value, expected });
      }
    }

    return {
      id: board.id,
      day: dayKey,
      line: formatLineLabel(lineKey),
      lifecycle: board.lifecycleStatus,
      creator: board.creator?.username ?? "",
      classification: derived ? "derived" : "legacy",
      storedDefectTotal: storedTotal,
      projectedDefectTotal: derived ? expectedTotal : null,
      mismatchedSlots,
    };
  });

  const activeByDayLine = new Map<string, string[]>();
  for (const board of boards) {
    if (board.lifecycleStatus !== LifecycleStatus.ACTIVE) continue;
    const key = `${board.productionDayKey}|${formatLineLabel(normalizeLineKey(board.productionLineKey))}`;
    activeByDayLine.set(key, [...(activeByDayLine.get(key) ?? []), board.id]);
  }
  const duplicateActive = [...activeByDayLine.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([key, ids]) => {
      const [day, line] = key.split("|");
      return { day, line, boardIds: ids };
    });

  const report = {
    generatedAt: new Date().toISOString(),
    window: { fromDay, toDay: today, days },
    dlrV2: cutoverDayKey ? { installed: true, cutoverDayKey } : { installed: false },
    legacyBoardsWithoutDayKey: legacyUnkeyedCount,
    v2EventsInWindow: events.length,
    boards: boardReports,
    duplicateActive,
  };

  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`PMB defect reconciliation (read-only) — ${fromDay} to ${today}`);
  console.log(
    cutoverDayKey
      ? `DLR v2 installed; derived boards start on ${cutoverDayKey}.`
      : "DLR v2 not installed; every board is legacy.",
  );
  console.log(`Boards without a production day key (legacy, not listed): ${legacyUnkeyedCount}`);
  console.log(`Eligible v2 defect events in window: ${events.length}`);
  console.table(
    boardReports.map((b) => ({
      day: b.day,
      line: b.line,
      lifecycle: b.lifecycle,
      creator: b.creator,
      class: b.classification,
      stored: b.storedDefectTotal,
      projected: b.projectedDefectTotal ?? "",
      mismatches: b.mismatchedSlots.length,
    })),
  );
  const mismatched = boardReports.filter((b) => b.mismatchedSlots.length > 0);
  if (mismatched.length > 0) {
    console.log("Derived boards whose stored values differ from the projection:");
    for (const b of mismatched) {
      console.log(`  ${b.day} ${b.line} (${b.id})`);
      for (const m of b.mismatchedSlots) {
        console.log(`    ${m.slot}: stored "${m.stored}" expected "${m.expected}"`);
      }
    }
  }
  if (duplicateActive.length > 0) {
    console.log("Days with more than one ACTIVE board for a line:");
    for (const d of duplicateActive) console.log(`  ${d.day} ${d.line}: ${d.boardIds.join(", ")}`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
