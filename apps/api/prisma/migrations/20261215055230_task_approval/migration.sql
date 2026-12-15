-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "approval_at" TIMESTAMP(3),
ADD COLUMN     "approval_note" TEXT,
ADD COLUMN     "approval_status" "ApprovalStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "approver_id" TEXT;

-- CreateIndex
CREATE INDEX "tasks_approver_id_approval_status_idx" ON "tasks"("approver_id", "approval_status");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
