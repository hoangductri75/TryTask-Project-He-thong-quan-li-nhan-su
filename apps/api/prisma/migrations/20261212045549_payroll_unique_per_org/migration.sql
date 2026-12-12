/*
  Warnings:

  - A unique constraint covering the columns `[org_id,month]` on the table `payroll_periods` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "payroll_periods_month_key";

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_org_id_month_key" ON "payroll_periods"("org_id", "month");
