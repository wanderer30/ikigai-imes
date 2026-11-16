-- CreateTable
CREATE TABLE "CategoryDefectReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productionDayKey" TEXT NOT NULL,
    "productionLineKey" TEXT,
    "slotLabel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "partName" TEXT NOT NULL DEFAULT '',
    "partNo" TEXT NOT NULL DEFAULT '',
    "lineNo" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CategoryDefectReport_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CategoryDefectReport_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CategoryDefectQuantity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reportId" TEXT NOT NULL,
    "categoryKey" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "CategoryDefectQuantity_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "CategoryDefectReport" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "CategoryDefectReport_idempotencyKey_key" ON "CategoryDefectReport"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CategoryDefectReport_day_line_slot_idx" ON "CategoryDefectReport"("productionDayKey", "productionLineKey", "slotLabel");

-- CreateIndex
CREATE INDEX "CategoryDefectReport_createdBy_idx" ON "CategoryDefectReport"("createdBy");

-- CreateIndex
CREATE INDEX "CategoryDefectReport_status_idx" ON "CategoryDefectReport"("status");

-- CreateIndex
CREATE INDEX "CategoryDefectQuantity_reportId_idx" ON "CategoryDefectQuantity"("reportId");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryDefectQuantity_reportId_categoryKey_key" ON "CategoryDefectQuantity"("reportId", "categoryKey");
