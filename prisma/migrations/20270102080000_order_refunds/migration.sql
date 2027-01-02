-- AlterTable
ALTER TABLE "Order" ADD COLUMN "refundedCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "refundedAt" TIMESTAMP(3),
ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "refundReason" TEXT,
ADD COLUMN "stripeRefundIds" TEXT,
ADD COLUMN "supplierCancelStatus" TEXT,
ADD COLUMN "supplierCancelNote" TEXT,
ADD COLUMN "refundLockAt" TIMESTAMP(3);
