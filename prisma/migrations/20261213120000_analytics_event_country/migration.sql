-- AlterTable
ALTER TABLE "AnalyticsEvent" ADD COLUMN "country" TEXT;

-- CreateIndex
CREATE INDEX "AnalyticsEvent_storeId_type_country_idx" ON "AnalyticsEvent"("storeId", "type", "country");
