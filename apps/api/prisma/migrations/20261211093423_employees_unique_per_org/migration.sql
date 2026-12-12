/*
  Warnings:

  - A unique constraint covering the columns `[org_id,employee_code]` on the table `employees` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[org_id,email]` on the table `employees` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "employees_email_key";

-- DropIndex
DROP INDEX "employees_employee_code_key";

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');

-- CreateIndex
CREATE UNIQUE INDEX "employees_org_id_employee_code_key" ON "employees"("org_id", "employee_code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_org_id_email_key" ON "employees"("org_id", "email");
