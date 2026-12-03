-- Phase 2: hall onboarding & approval

-- Documents now point at a private storage key instead of a URL.
ALTER TABLE "HallDocument" RENAME COLUMN "fileUrl" TO "fileKey";
ALTER TABLE "HallDocument" ADD COLUMN "fileName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "HallDocument" ADD COLUMN "mimeType" TEXT NOT NULL DEFAULT '';
ALTER TABLE "HallDocument" ADD COLUMN "sizeBytes" INTEGER NOT NULL DEFAULT 0;

-- Review timeline.
ALTER TABLE "Hall" ADD COLUMN "submittedAt" TIMESTAMP(3);
ALTER TABLE "Hall" ADD COLUMN "approvedAt" TIMESTAMP(3);

-- A DRAFT may not have its capacity yet (0/0 until the capacity step is saved).
-- Anything submitted still needs 0 < capacityMin <= capacityMax.
ALTER TABLE "Hall" DROP CONSTRAINT "Hall_capacity_range";
ALTER TABLE "Hall" ADD CONSTRAINT "Hall_capacity_range" CHECK (
  ("capacityMin" > 0 AND "capacityMin" <= "capacityMax")
  OR ("status" = 'DRAFT' AND "capacityMin" = 0 AND "capacityMax" = 0)
);
