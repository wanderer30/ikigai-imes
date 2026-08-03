import { PersonnelCategory } from "@prisma/client";
import {
  listPersonnelNames,
  seedDefaultPersonnelNamesIfEmpty,
} from "@/lib/services/personnel.service";

export async function getFormPersonnelNames() {
  await seedDefaultPersonnelNamesIfEmpty();
  const [workerNames, nurseNames] = await Promise.all([
    listPersonnelNames(PersonnelCategory.WORKER),
    listPersonnelNames(PersonnelCategory.NURSE),
  ]);
  return { workerNames, nurseNames };
}
