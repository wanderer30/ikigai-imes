-- CreateTable
CREATE TABLE `Device` (
    `id` VARCHAR(191) NOT NULL,
    `deviceCode` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `ownerUserId` VARCHAR(191) NOT NULL,
    `lineCode` VARCHAR(191) NULL,
    `tokenHash` VARCHAR(191) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastSeenAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Device_deviceCode_key`(`deviceCode`),
    INDEX `Device_ownerUserId_idx`(`ownerUserId`),
    INDEX `Device_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionCountEvent` (
    `id` VARCHAR(191) NOT NULL,
    `deviceId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `productionDayKey` VARCHAR(191) NOT NULL,
    `slotLabel` VARCHAR(191) NOT NULL,
    `submissionId` VARCHAR(191) NOT NULL,
    `acceptedQuantity` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductionCountEvent_productionDayKey_idx`(`productionDayKey`),
    INDEX `ProductionCountEvent_submissionId_idx`(`submissionId`),
    INDEX `ProductionCountEvent_deviceId_idx`(`deviceId`),
    UNIQUE INDEX `ProductionCountEvent_deviceId_eventId_key`(`deviceId`, `eventId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Device` ADD CONSTRAINT `Device_ownerUserId_fkey` FOREIGN KEY (`ownerUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionCountEvent` ADD CONSTRAINT `ProductionCountEvent_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `Device`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
