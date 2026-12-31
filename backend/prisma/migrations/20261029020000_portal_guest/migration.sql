-- Portal publik: pembeli tamu
ALTER TABLE `Transaction` ADD COLUMN `guestName` VARCHAR(191) NULL;
ALTER TABLE `Transaction` ADD COLUMN `guestPhone` VARCHAR(191) NULL;
