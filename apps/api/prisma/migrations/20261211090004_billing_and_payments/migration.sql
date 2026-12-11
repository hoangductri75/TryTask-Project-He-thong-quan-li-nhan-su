-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "max_employees" INTEGER NOT NULL DEFAULT 50,
ADD COLUMN     "paid_until" TIMESTAMP(3),
ADD COLUMN     "trial_ends_at" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + interval '3 months');

-- CreateTable
CREATE TABLE "payment_requests" (
    "id" TEXT NOT NULL,
    "org_id" TEXT NOT NULL,
    "requested_by" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "max_employees" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "discount_percent" INTEGER NOT NULL,
    "note" TEXT,
    "bill_image" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reject_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by" TEXT,

    CONSTRAINT "payment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_requests_org_id_idx" ON "payment_requests"("org_id");

-- AddForeignKey
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
