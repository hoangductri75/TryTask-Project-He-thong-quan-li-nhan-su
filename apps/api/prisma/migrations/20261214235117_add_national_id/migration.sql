-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "national_id_enc" TEXT,
ADD COLUMN     "national_id_last3" TEXT;

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');
