-- Hentikan / hapus langganan PPPoE + batasi reminder tagihan
-- Ini adalah migrasi buatan-tangan (setara diff Prisma); jangan diedit setelah diterapkan.

-- Status TERMINATED: dihentikan admin (manual) atau otomatis karena tak dibayar
ALTER TABLE `PppoeSubscription` MODIFY `status` ENUM('ACTIVE', 'EXPIRED', 'SUSPENDED', 'TERMINATED') NOT NULL DEFAULT 'ACTIVE';

-- Kapan & kenapa langganan dihentikan
ALTER TABLE `PppoeSubscription` ADD COLUMN `terminatedAt` DATETIME(3) NULL;
ALTER TABLE `PppoeSubscription` ADD COLUMN `terminationReason` VARCHAR(191) NULL;

-- Penghitung pengingat WA per tagihan (dibatasi setting invoiceMaxReminders)
ALTER TABLE `PppoeInvoice` ADD COLUMN `remindCount` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `PppoeInvoice` ADD COLUMN `lastRemindedAt` DATETIME(3) NULL;

-- Langganan boleh dihapus admin: riwayat transaksi tetap disimpan (pppoeSubId = NULL)
ALTER TABLE `Transaction` DROP FOREIGN KEY `Transaction_pppoeSubId_fkey`;
ALTER TABLE `Transaction` ADD CONSTRAINT `Transaction_pppoeSubId_fkey` FOREIGN KEY (`pppoeSubId`) REFERENCES `PppoeSubscription`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
