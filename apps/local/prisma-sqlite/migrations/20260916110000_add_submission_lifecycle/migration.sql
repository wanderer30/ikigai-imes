-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_FormSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "formVersionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "productionDayKey" TEXT,
    "lifecycleStatus" TEXT,
    "productionLineKey" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FormSubmission_formVersionId_fkey" FOREIGN KEY ("formVersionId") REFERENCES "FormVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FormSubmission_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FormSubmission_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_FormSubmission" ("id", "formVersionId", "status", "createdBy", "createdAt", "updatedBy", "updatedAt")
SELECT "id", "formVersionId", "status", "createdBy", "createdAt", "updatedBy", "updatedAt" FROM "FormSubmission";
DROP TABLE "FormSubmission";
ALTER TABLE "new_FormSubmission" RENAME TO "FormSubmission";
CREATE INDEX "FormSubmission_formVersionId_idx" ON "FormSubmission"("formVersionId");
CREATE INDEX "FormSubmission_createdBy_idx" ON "FormSubmission"("createdBy");
CREATE INDEX "FormSubmission_status_idx" ON "FormSubmission"("status");
CREATE INDEX "FormSubmission_productionDayKey_idx" ON "FormSubmission"("productionDayKey");
CREATE INDEX "FormSubmission_lifecycleStatus_idx" ON "FormSubmission"("lifecycleStatus");
CREATE INDEX "FormSubmission_createdBy_productionDayKey_productionLineKey_idx" ON "FormSubmission"("createdBy", "productionDayKey", "productionLineKey");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
