-- AlterTable
ALTER TABLE `ChatConversation` ADD COLUMN `mode` VARCHAR(191) NOT NULL DEFAULT 'ADMIN';

-- AlterTable
ALTER TABLE `ChatMessage` ADD COLUMN `isFromAi` BOOLEAN NOT NULL DEFAULT false;
