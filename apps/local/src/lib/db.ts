import { createPrismaStore, getPrismaClient } from "@mes/store/prisma";

/**
 * Local / offline product uses the Prisma DataStore (MySQL in dev, SQLite in .exe).
 */
export const dataStore = createPrismaStore();
export const db = getPrismaClient(dataStore);
