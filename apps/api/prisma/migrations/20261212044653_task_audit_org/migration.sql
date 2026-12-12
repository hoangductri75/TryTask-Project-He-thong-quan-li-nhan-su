-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');
