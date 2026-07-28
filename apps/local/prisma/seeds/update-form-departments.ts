import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const updates = [
  { name: "Molding Tally Sheet", department: "Molding" },
  { name: "Parts Manufacturing Control Record (Molding)", department: "Molding" },
  { name: "Production Management Board", department: "Assembly" },
  { name: "Production Daily Defect Loss Report", department: "Assembly" },
  { name: "Production Control Record (Assembly)", department: "Assembly" },
];

async function main() {
  console.log("Updating form departments...\n");

  for (const update of updates) {
    const result = await prisma.form.updateMany({
      where: { name: update.name },
      data: { department: update.department },
    });
    console.log(`  ✓ ${update.name} → ${update.department} (${result.count} updated)`);
  }

  console.log("\n✓ Form departments updated.");
}

main()
  .catch((error) => {
    console.error("\n✗ Update failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
