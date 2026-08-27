import { PersonnelCategory } from "@prisma/client";
import { db } from "@/lib/db";
import { DEFAULT_NURSE_NAMES } from "@/lib/constants/nurses";
import { listActiveWorkerNames } from "@/lib/services/user.service";

export type PersonnelCategoryKey = keyof typeof PersonnelCategory;

export const PERSONNEL_CATEGORY_LABELS: Record<PersonnelCategory, string> = {
  SUPERVISOR: "Supervisors",
  MANAGER: "Managers",
  WORKER: "Workers",
  NURSE: "Nurses",
};

export const PERSONNEL_CATEGORIES = Object.values(PersonnelCategory);

export async function listPersonnelNames(category: PersonnelCategory): Promise<string[]> {
  const rows = await db.personnelName.findMany({
    where: { category },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true },
  });

  if (rows.length > 0) {
    return rows.map((row) => row.name);
  }

  return getPersonnelFallbackNames(category);
}

async function getPersonnelFallbackNames(category: PersonnelCategory): Promise<string[]> {
  switch (category) {
    case PersonnelCategory.WORKER:
      return listActiveWorkerNames();
    case PersonnelCategory.NURSE:
      return [...DEFAULT_NURSE_NAMES];
    default:
      return [];
  }
}

export async function listPersonnelEntriesByCategory() {
  const entries = await db.personnelName.findMany({
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });

  return PERSONNEL_CATEGORIES.map((category) => ({
    category,
    label: PERSONNEL_CATEGORY_LABELS[category],
    entries: entries.filter((entry) => entry.category === category),
  }));
}

export async function addPersonnelName(category: PersonnelCategory, name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Name is required");
  }

  const maxOrder = await db.personnelName.aggregate({
    where: { category },
    _max: { sortOrder: true },
  });

  return db.personnelName.create({
    data: {
      category,
      name: trimmed,
      sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
    },
  });
}

export async function deletePersonnelName(id: string) {
  return db.personnelName.delete({ where: { id } });
}

export async function seedDefaultPersonnelNamesIfEmpty() {
  const count = await db.personnelName.count();
  if (count > 0) return;

  const workerNames = await listActiveWorkerNames();
  const seedRows: { category: PersonnelCategory; name: string; sortOrder: number }[] = [];

  workerNames.forEach((name, index) => {
    seedRows.push({ category: PersonnelCategory.WORKER, name, sortOrder: index });
  });

  DEFAULT_NURSE_NAMES.forEach((name, index) => {
    seedRows.push({ category: PersonnelCategory.NURSE, name, sortOrder: index });
  });

  if (seedRows.length > 0) {
    // No skipDuplicates: SQLite Prisma client types reject it. Table is empty
    // when we get here (count === 0), so plain createMany is enough.
    await db.personnelName.createMany({ data: seedRows });
  }
}
