-- CreateTable
CREATE TABLE "Device" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "lineCode" TEXT,
    "tokenHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Device_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductionCountEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "occurredAt" DATETIME NOT NULL,
    "productionDayKey" TEXT NOT NULL,
    "slotLabel" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "acceptedQuantity" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductionCountEvent_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Device_deviceCode_key" ON "Device"("deviceCode");

-- CreateIndex
CREATE INDEX "Device_ownerUserId_idx" ON "Device"("ownerUserId");

-- CreateIndex
CREATE INDEX "Device_isActive_idx" ON "Device"("isActive");

-- CreateIndex
CREATE INDEX "ProductionCountEvent_productionDayKey_idx" ON "ProductionCountEvent"("productionDayKey");

-- CreateIndex
CREATE INDEX "ProductionCountEvent_submissionId_idx" ON "ProductionCountEvent"("submissionId");

-- CreateIndex
CREATE INDEX "ProductionCountEvent_deviceId_idx" ON "ProductionCountEvent"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionCountEvent_deviceId_eventId_key" ON "ProductionCountEvent"("deviceId", "eventId");
