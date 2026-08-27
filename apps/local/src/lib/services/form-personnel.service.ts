import { PersonnelCategory } from "@prisma/client";
import {
  listPersonnelNames,
  seedDefaultPersonnelNamesIfEmpty,
} from "@/lib/services/personnel.service";

/** Seeds defaults then lists names — intentional write-on-read until migrate/launcher seed covers personnel. */
export async function getFormPersonnelNames() {
  await seedDefaultPersonnelNamesIfEmpty();
  const [workerNames, nurseNames] = await Promise.all([
    listPersonnelNames(PersonnelCategory.WORKER),
    listPersonnelNames(PersonnelCategory.NURSE),
  ]);
  return { workerNames, nurseNames };
}
