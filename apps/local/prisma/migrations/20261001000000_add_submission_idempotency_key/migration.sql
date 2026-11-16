-- AlterTable
ALTER TABLE `FormSubmission` ADD COLUMN `idempotencyKey` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `FormSubmission_idempotencyKey_key` ON `FormSubmission`(`idempotencyKey`);
