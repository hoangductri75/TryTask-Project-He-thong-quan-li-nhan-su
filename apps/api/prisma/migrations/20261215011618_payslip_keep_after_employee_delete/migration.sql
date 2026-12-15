-- DropForeignKey
ALTER TABLE "payslips" DROP CONSTRAINT "payslips_employee_id_fkey";

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');

-- AlterTable
ALTER TABLE "payslips" ALTER COLUMN "employee_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
