-- AlterTable
ALTER TABLE `FormSubmission` ADD COLUMN `productionDayKey` VARCHAR(191) NULL,
    ADD COLUMN `lifecycleStatus` ENUM('ACTIVE', 'ARCHIVED') NULL,
    ADD COLUMN `productionLineKey` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `FormSubmission_productionDayKey_idx` ON `FormSubmission`(`productionDayKey`);

-- CreateIndex
CREATE INDEX `FormSubmission_lifecycleStatus_idx` ON `FormSubmission`(`lifecycleStatus`);

-- CreateIndex
CREATE INDEX `FormSubmission_createdBy_productionDayKey_productionLineKey_idx` ON `FormSubmission`(`createdBy`, `productionDayKey`, `productionLineKey`);
