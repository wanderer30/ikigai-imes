/**
 * Quick verification of ACTIVE board + Actual Qty after Pi counts.
 */
import { LifecycleStatus, PrismaClient } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";

const prisma = new PrismaClient();

async function main() {
  const day = getProductionDayKey();
  const admin = await prisma.user.findUnique({ where: { username: "admin" } });
  if (!admin) throw new Error("admin missing");

  const active = await prisma.formSubmission.findMany({
    where: {
      createdBy: admin.id,
      lifecycleStatus: LifecycleStatus.ACTIVE,
      productionDayKey: day,
    },
    select: {
      id: true,
      productionDayKey: true,
      lifecycleStatus: true,
      updatedAt: true,
      values: {
        where: {
          field: {
            label: {
              contains: "Actual Quantity",
            },
          },
        },
        select: { value: true, field: { select: { label: true } } },
      },
    },
  });

  const archived = await prisma.formSubmission.count({
    where: {
      createdBy: admin.id,
      lifecycleStatus: LifecycleStatus.ARCHIVED,
      formVersion: { form: { name: "Production Management Board" } },
    },
  });

  console.log(JSON.stringify({ day, activeCount: active.length, archivedCount: archived, active }, null, 2));
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
