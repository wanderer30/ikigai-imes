-- CreateTable
CREATE TABLE `CategoryDefectReport` (
    `id` VARCHAR(191) NOT NULL,
    `productionDayKey` VARCHAR(191) NOT NULL,
    `productionLineKey` VARCHAR(191) NULL,
    `slotLabel` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'DONE', 'NEEDS_REVISION', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `partName` VARCHAR(191) NOT NULL DEFAULT '',
    `partNo` VARCHAR(191) NOT NULL DEFAULT '',
    `lineNo` VARCHAR(191) NOT NULL DEFAULT '',
    `createdBy` VARCHAR(191) NOT NULL,
    `updatedBy` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CategoryDefectReport_idempotencyKey_key`(`idempotencyKey`),
    INDEX `CategoryDefectReport_day_line_slot_idx`(`productionDayKey`, `productionLineKey`, `slotLabel`),
    INDEX `CategoryDefectReport_createdBy_idx`(`createdBy`),
    INDEX `CategoryDefectReport_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CategoryDefectQuantity` (
    `id` VARCHAR(191) NOT NULL,
    `reportId` VARCHAR(191) NOT NULL,
    `categoryKey` VARCHAR(191) NOT NULL,
    `quantity` INTEGER NOT NULL,

    INDEX `CategoryDefectQuantity_reportId_idx`(`reportId`),
    UNIQUE INDEX `CategoryDefectQuantity_reportId_categoryKey_key`(`reportId`, `categoryKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CategoryDefectReport` ADD CONSTRAINT `CategoryDefectReport_createdBy_fkey` FOREIGN KEY (`createdBy`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CategoryDefectReport` ADD CONSTRAINT `CategoryDefectReport_updatedBy_fkey` FOREIGN KEY (`updatedBy`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CategoryDefectQuantity` ADD CONSTRAINT `CategoryDefectQuantity_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `CategoryDefectReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
