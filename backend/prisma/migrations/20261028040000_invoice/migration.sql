-- Tagihan PPPoE bulanan
ALTER TABLE `Transaction` MODIFY `type` ENUM('VOUCHER', 'PPPOE_NEW', 'PPPOE_RENEWAL', 'TOPUP', 'INVOICE') NOT NULL;
ALTER TABLE `Transaction` ADD COLUMN `invoiceId` VARCHAR(191) NULL;

CREATE TABLE `PppoeInvoice` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `subscriptionId` VARCHAR(191) NOT NULL,
    `period` DATETIME(3) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `status` ENUM('PENDING', 'PAID', 'PAID_LATE', 'FAILED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `dueDate` DATETIME(3) NOT NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `PppoeInvoice_subscriptionId_period_key` ON `PppoeInvoice`(`subscriptionId`, `period`);
CREATE INDEX `PppoeInvoice_userId_status_idx` ON `PppoeInvoice`(`userId`, `status`);
CREATE INDEX `PppoeInvoice_status_dueDate_idx` ON `PppoeInvoice`(`status`, `dueDate`);

ALTER TABLE `Transaction` ADD CONSTRAINT `Transaction_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `PppoeInvoice`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `PppoeInvoice` ADD CONSTRAINT `PppoeInvoice_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PppoeInvoice` ADD CONSTRAINT `PppoeInvoice_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `PppoeSubscription`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
