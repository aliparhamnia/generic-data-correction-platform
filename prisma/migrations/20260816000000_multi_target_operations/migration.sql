-- AlterTable
ALTER TABLE "CorrectionRequestItem" ADD COLUMN "operationId" TEXT NOT NULL DEFAULT 'main';
ALTER TABLE "CorrectionRequestItem" ADD COLUMN "databaseEnv" TEXT NOT NULL DEFAULT 'TARGET_DATABASE_URL';

-- CreateIndex
CREATE INDEX "CorrectionRequestItem_operationId_idx" ON "CorrectionRequestItem"("operationId");
