-- CreateTable
CREATE TABLE "StoreModule" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "configJson" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "lastStatus" TEXT,

    CONSTRAINT "StoreModule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreModule_storeId_idx" ON "StoreModule"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreModule_storeId_moduleId_key" ON "StoreModule"("storeId", "moduleId");

-- AddForeignKey
ALTER TABLE "StoreModule" ADD CONSTRAINT "StoreModule_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
