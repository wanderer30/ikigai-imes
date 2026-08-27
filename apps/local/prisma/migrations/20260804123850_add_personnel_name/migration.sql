-- CreateTable
CREATE TABLE `PersonnelName` (
    `id` VARCHAR(191) NOT NULL,
    `category` ENUM('SUPERVISOR', 'MANAGER', 'WORKER', 'NURSE') NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PersonnelName_category_idx`(`category`),
    UNIQUE INDEX `PersonnelName_category_name_key`(`category`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
