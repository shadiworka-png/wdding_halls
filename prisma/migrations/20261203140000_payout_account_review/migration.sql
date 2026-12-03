-- AlterTable
ALTER TABLE "Hall" ADD COLUMN     "payoutAccountRequestedAt" TIMESTAMP(3),
ADD COLUMN     "pendingIban" TEXT,
ADD COLUMN     "pendingPayoutAccountName" TEXT;

