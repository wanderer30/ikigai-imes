/**
 * Backfill productionDayKey / lifecycleStatus for Management Board submissions.
 * Does not delete data or change review status.
 *
 *   pnpm --filter @mes/local seed:lifecycle-backfill
 */
import {
  FormStatus,
  LifecycleStatus,
  PrismaClient,
} from "@prisma/client";
import {
  getProductionDayKey,
  getSubmissionDateFromValues,
  isSubmissionForProductionDay,
} from "@mes/shared";

const MANAGEMENT_BOARD_FORM_NAME = "Production Management Board";
const prisma = new PrismaClient();

function dayKeyFromSubmission(
  values: Array<{ value: string | null; field: { label: string } }>,
  createdAt: Date,
): string {
  const raw = getSubmissionDateFromValues(values);
  if (raw) {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  }
  return getProductionDayKey(createdAt);
}

async function main() {
  const currentDay = getProductionDayKey();
  const form = await prisma.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });

  if (!form) {
    console.log("No Management Board form — nothing to backfill.");
    return;
  }

  const submissions = await prisma.formSubmission.findMany({
    where: { formVersion: { formId: form.id } },
    orderBy: { createdAt: "desc" },
    include: {
      values: { select: { value: true, field: { select: { label: true } } } },
    },
  });

  console.log(`Backfilling ${submissions.length} Management Board submissions…`);
  console.log(`Current production day: ${currentDay}`);

  // Group by user + day + line
  type Key = string;
  const groups = new Map<Key, typeof submissions>();

  for (const s of submissions) {
    const dayKey = dayKeyFromSubmission(s.values, s.createdAt);
    const lineKey = s.productionLineKey?.trim() || "";
    const key = `${s.createdBy}|${dayKey}|${lineKey}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);

    if (s.productionDayKey !== dayKey) {
      await prisma.formSubmission.update({
        where: { id: s.id },
        data: { productionDayKey: dayKey },
      });
    }
  }

  let activeCount = 0;
  let archivedCount = 0;

  for (const [key, list] of groups) {
    const [, dayKey] = key.split("|");
    // Already ordered by createdAt desc from query, but re-sort per group
    list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const canonical = list[0]!;
    const wantActive = dayKey === currentDay;

    for (let i = 0; i < list.length; i++) {
      const row = list[i]!;
      const lifecycle =
        i === 0 && wantActive
          ? LifecycleStatus.ACTIVE
          : LifecycleStatus.ARCHIVED;

      await prisma.formSubmission.update({
        where: { id: row.id },
        data: {
          productionDayKey: dayKey,
          lifecycleStatus: lifecycle,
          // never touch status (review)
        },
      });

      if (lifecycle === LifecycleStatus.ACTIVE) activeCount += 1;
      else archivedCount += 1;
    }

    void canonical;
    void isSubmissionForProductionDay;
  }

  console.log(`Done. ACTIVE=${activeCount}, ARCHIVED=${archivedCount}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
