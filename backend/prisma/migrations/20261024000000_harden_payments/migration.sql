-- Hardening alur pembayaran:
-- 1. gopayTrxId unik -> satu pembayaran gateway hanya bisa melunasi satu transaksi
-- 2. Kolom voucherProfileId -> rekonsiliasi voucher bisa meng-assign voucher
-- 3. Status PAID_LATE -> pembayaran yang datang setelah transaksi expired

-- AlterTable
ALTER TABLE `Transaction` ADD COLUMN `voucherProfileId` VARCHAR(191) NULL;

-- AlterTable (perluas enum status transaksi)
ALTER TABLE `Transaction` MODIFY `status` ENUM('PENDING', 'PAID', 'PAID_LATE', 'FAILED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'PENDING';

-- Bersihkan gopayTrxId duplikat data lama sebelum unique index dibuat.
-- Hanya transaksi PAID yang perlu mempertahankannya sebagai bukti konsumsi pembayaran.
UPDATE `Transaction` SET `gopayTrxId` = NULL WHERE `status` <> 'PAID' AND `gopayTrxId` IS NOT NULL;

UPDATE `Transaction` t
JOIN `Transaction` t2
  ON t.gopayTrxId = t2.gopayTrxId
 AND (t2.paidAt < t.paidAt OR (t2.paidAt = t.paidAt AND t2.id < t.id))
SET t.gopayTrxId = NULL
WHERE t.`status` = 'PAID' AND t.gopayTrxId IS NOT NULL;

-- CreateIndex
ALTER TABLE `Transaction` ADD UNIQUE INDEX `Transaction_gopayTrxId_key`(`gopayTrxId`);
