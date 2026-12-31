-- Tandai voucher untuk penjualan fisik (tidak bisa dibeli online)
ALTER TABLE `VoucherCode` ADD COLUMN `isOffline` BOOLEAN NOT NULL DEFAULT false;
