/*
  Warnings:

  - A unique constraint covering the columns `[join_code]` on the table `organizations` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "join_code" TEXT,
ALTER COLUMN "trial_ends_at" SET DEFAULT (CURRENT_TIMESTAMP + interval '3 months');

-- CreateTable
CREATE TABLE "join_requests" (
    "id" TEXT NOT NULL,
    "org_id" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "user_id" TEXT,
    "email" TEXT NOT NULL,
    "full_name" TEXT,
    "message" TEXT,
    "role_id" TEXT,
    "created_by_id" TEXT,
    "decided_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "join_requests_org_id_status_idx" ON "join_requests"("org_id", "status");

-- CreateIndex
CREATE INDEX "join_requests_user_id_status_idx" ON "join_requests"("user_id", "status");

-- CreateIndex
CREATE INDEX "join_requests_email_status_idx" ON "join_requests"("email", "status");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_join_code_key" ON "organizations"("join_code");

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
