-- AlterTable
ALTER TABLE "attendance_records" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "leave_requests" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "payroll_periods" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "payslips" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "positions" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "salary_profiles" ADD COLUMN     "org_id" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "org_id" TEXT;

-- CreateIndex
CREATE INDEX "attendance_records_org_id_idx" ON "attendance_records"("org_id");

-- CreateIndex
CREATE INDEX "audit_logs_org_id_idx" ON "audit_logs"("org_id");

-- CreateIndex
CREATE INDEX "departments_org_id_idx" ON "departments"("org_id");

-- CreateIndex
CREATE INDEX "employees_org_id_idx" ON "employees"("org_id");

-- CreateIndex
CREATE INDEX "leave_requests_org_id_idx" ON "leave_requests"("org_id");

-- CreateIndex
CREATE INDEX "notifications_org_id_idx" ON "notifications"("org_id");

-- CreateIndex
CREATE INDEX "payroll_periods_org_id_idx" ON "payroll_periods"("org_id");

-- CreateIndex
CREATE INDEX "payslips_org_id_idx" ON "payslips"("org_id");

-- CreateIndex
CREATE INDEX "positions_org_id_idx" ON "positions"("org_id");

-- CreateIndex
CREATE INDEX "salary_profiles_org_id_idx" ON "salary_profiles"("org_id");

-- CreateIndex
CREATE INDEX "tasks_org_id_idx" ON "tasks"("org_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_profiles" ADD CONSTRAINT "salary_profiles_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Gan toan bo du lieu hien co vao to chuc mac dinh
UPDATE "departments" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "positions" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "employees" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "attendance_records" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "leave_requests" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "tasks" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "notifications" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "salary_profiles" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "payroll_periods" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "payslips" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;
UPDATE "audit_logs" SET "org_id" = (SELECT "id" FROM "organizations" WHERE "is_default" = true LIMIT 1) WHERE "org_id" IS NULL;

