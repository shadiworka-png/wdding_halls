-- Phase 6: site admin dashboard (disputes, hall payout account)


-- CreateEnum
CREATE TYPE "DisputeAction" AS ENUM ('NONE', 'REFUND', 'CANCEL_BOOKING', 'CONFIRM_BOOKING');

-- AlterTable
ALTER TABLE "Dispute" ADD COLUMN     "action" "DisputeAction",
ADD COLUMN     "refundAmount" INTEGER,
ADD COLUMN     "resolvedAt" TIMESTAMP(3),
ADD COLUMN     "resolvedById" TEXT;

-- AlterTable
ALTER TABLE "Hall" ADD COLUMN     "payoutAccountName" TEXT;

-- CreateIndex
CREATE INDEX "Dispute_bookingId_idx" ON "Dispute"("bookingId");

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- At most one OPEN dispute per booking.
CREATE UNIQUE INDEX "Dispute_one_open_per_booking" ON "Dispute"("bookingId") WHERE "status" = 'OPEN';

-- At most one bank-transfer deposit awaiting review per booking.
CREATE UNIQUE INDEX "Transaction_one_pending_bank_deposit" ON "Transaction"("bookingId")
  WHERE "type" = 'DEPOSIT' AND "method" = 'BANK_TRANSFER' AND "status" = 'PENDING';

-- Payouts and commission are released once per booking.
CREATE UNIQUE INDEX "Transaction_one_payout_per_booking" ON "Transaction"("bookingId")
  WHERE "type" = 'PAYOUT' AND "status" <> 'FAILED';
CREATE UNIQUE INDEX "Transaction_one_commission_per_booking" ON "Transaction"("bookingId")
  WHERE "type" = 'COMMISSION' AND "status" <> 'FAILED';
