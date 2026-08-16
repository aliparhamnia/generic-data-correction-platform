-- AlterEnum
ALTER TYPE "CorrectionStatus" ADD VALUE IF NOT EXISTS 'PENDING_ROLLBACK';
ALTER TYPE "CorrectionStatus" ADD VALUE IF NOT EXISTS 'ROLLING_BACK';
ALTER TYPE "CorrectionStatus" ADD VALUE IF NOT EXISTS 'ROLLED_BACK';

-- AlterTable
ALTER TABLE "CorrectionRequest" ADD COLUMN IF NOT EXISTS "rollbackReason" TEXT;
ALTER TABLE "CorrectionRequest" ADD COLUMN IF NOT EXISTS "rolledBackAt" TIMESTAMP(3);
ALTER TABLE "CorrectionRequest" ADD COLUMN IF NOT EXISTS "rolledBackById" TEXT;
ALTER TABLE "CorrectionRequest" ADD COLUMN IF NOT EXISTS "rollbackRequestedById" TEXT;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CorrectionRequest_rolledBackById_fkey'
  ) THEN
    ALTER TABLE "CorrectionRequest"
      ADD CONSTRAINT "CorrectionRequest_rolledBackById_fkey"
      FOREIGN KEY ("rolledBackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CorrectionRequest_rollbackRequestedById_fkey'
  ) THEN
    ALTER TABLE "CorrectionRequest"
      ADD CONSTRAINT "CorrectionRequest_rollbackRequestedById_fkey"
      FOREIGN KEY ("rollbackRequestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
