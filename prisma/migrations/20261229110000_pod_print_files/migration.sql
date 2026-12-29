-- AlterTable
ALTER TABLE "Product" ADD COLUMN "printFileUrl" TEXT,
ADD COLUMN "printPlacement" TEXT;

-- AlterTable
ALTER TABLE "Variant" ADD COLUMN "printFileUrl" TEXT;
