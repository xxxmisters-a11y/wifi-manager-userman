-- Pelacakan pemakaian & pembersihan voucher dari router
ALTER TABLE `VoucherCode` ADD COLUMN `usedAt` DATETIME(3) NULL;
ALTER TABLE `VoucherCode` ADD COLUMN `umDeleted` BOOLEAN NOT NULL DEFAULT false;
