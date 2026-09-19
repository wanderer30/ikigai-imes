import { PrismaClient } from "@prisma/client";

async function main() {
  const p = new PrismaClient();
  const submissionId = process.argv[2] ?? "cmu3h3gkr0001lp6wjzutfhu0";

  const rows = await p.submissionValue.findMany({
    where: {
      submissionId,
      field: {
        label: {
          in: [
            "10:00-10:30 — Actual Quantity",
            "10:00-10:30 — Difference",
            "10:00-10:30 — Plan Quantity",
          ],
        },
      },
    },
    select: { value: true, field: { select: { label: true } } },
  });

  console.log(
    rows.map((r) => ({ label: r.field.label, value: r.value })),
  );
  console.log(
    "productionCountEvent count:",
    await p.productionCountEvent.count(),
  );
  await p.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
