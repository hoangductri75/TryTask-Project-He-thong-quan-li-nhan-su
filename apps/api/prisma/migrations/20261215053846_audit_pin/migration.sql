-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "audit_pin_fails" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "audit_pin_hash" TEXT,
ADD COLUMN     "audit_pin_locked_until" TIMESTAMP(3),
ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');
