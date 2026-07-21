-- AlterTable
ALTER TABLE `FormField` ADD COLUMN `columnSpan` INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN `sectionId` VARCHAR(191) NULL,
    ADD COLUMN `sectionTitle` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `FormSection` (
    `id` VARCHAR(191) NOT NULL,
    `formVersionId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `order` INTEGER NOT NULL,
    `columns` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FormSection_formVersionId_idx`(`formVersionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `FormField_sectionId_idx` ON `FormField`(`sectionId`);

-- AddForeignKey
ALTER TABLE `FormSection` ADD CONSTRAINT `FormSection_formVersionId_fkey` FOREIGN KEY (`formVersionId`) REFERENCES `FormVersion`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FormField` ADD CONSTRAINT `FormField_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `FormSection`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
