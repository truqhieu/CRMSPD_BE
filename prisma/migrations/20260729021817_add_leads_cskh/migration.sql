-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('PENDING', 'SUCCESS', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('UNKNOWN', 'PURCHASED', 'NOT_PURCHASED');

-- CreateEnum
CREATE TYPE "AssignmentKind" AS ENUM ('ASSIGN', 'TRANSFER');

-- CreateEnum
CREATE TYPE "AssignmentApprovalStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "skill_lines" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "catalog_items" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "page_staff_id" UUID,
    "source_code" TEXT,
    "source_name" TEXT,
    "data_date" TIMESTAMP(3) NOT NULL,
    "customer_name" TEXT NOT NULL,
    "gender" TEXT,
    "facebook_url" TEXT,
    "email" TEXT,
    "raw_note" TEXT,
    "province_name" TEXT,
    "disease_name" TEXT,
    "condition_name" TEXT,
    "assigned_cvtv_id" UUID,
    "current_tag_code" TEXT,
    "current_tag_name" TEXT,
    "last_consult_note" TEXT,
    "appointment_at" TIMESTAMP(3),
    "appointment_status" "AppointmentStatus" NOT NULL DEFAULT 'PENDING',
    "purchase_status" "PurchaseStatus" NOT NULL DEFAULT 'UNKNOWN',
    "cancel_reason" TEXT,
    "no_purchase_reason" TEXT,
    "is_duplicate" BOOLEAN NOT NULL DEFAULT false,
    "duplicate_of_lead_id" UUID,
    "is_transferred" BOOLEAN NOT NULL DEFAULT false,
    "pending_transfer_to_id" UUID,
    "pending_transfer_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_phones" (
    "id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "raw_phone" TEXT NOT NULL,
    "normalized_phone" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_phones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_assignment_logs" (
    "id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "kind" "AssignmentKind" NOT NULL DEFAULT 'ASSIGN',
    "from_cvtv_id" UUID,
    "to_cvtv_id" UUID NOT NULL,
    "reason" TEXT,
    "mode" TEXT,
    "approval_status" "AssignmentApprovalStatus" NOT NULL DEFAULT 'NONE',
    "approved_by" UUID,
    "approved_at" TIMESTAMP(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_assignment_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "catalog_items_type_is_active_idx" ON "catalog_items"("type", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_items_type_code_key" ON "catalog_items"("type", "code");

-- CreateIndex
CREATE INDEX "leads_assigned_cvtv_id_idx" ON "leads"("assigned_cvtv_id");

-- CreateIndex
CREATE INDEX "leads_page_staff_id_idx" ON "leads"("page_staff_id");

-- CreateIndex
CREATE INDEX "leads_data_date_idx" ON "leads"("data_date");

-- CreateIndex
CREATE INDEX "leads_is_duplicate_idx" ON "leads"("is_duplicate");

-- CreateIndex
CREATE INDEX "lead_phones_normalized_phone_idx" ON "lead_phones"("normalized_phone");

-- CreateIndex
CREATE INDEX "lead_phones_lead_id_idx" ON "lead_phones"("lead_id");

-- CreateIndex
CREATE INDEX "lead_assignment_logs_lead_id_idx" ON "lead_assignment_logs"("lead_id");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_page_staff_id_fkey" FOREIGN KEY ("page_staff_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_cvtv_id_fkey" FOREIGN KEY ("assigned_cvtv_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_phones" ADD CONSTRAINT "lead_phones_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignment_logs" ADD CONSTRAINT "lead_assignment_logs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignment_logs" ADD CONSTRAINT "lead_assignment_logs_from_cvtv_id_fkey" FOREIGN KEY ("from_cvtv_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignment_logs" ADD CONSTRAINT "lead_assignment_logs_to_cvtv_id_fkey" FOREIGN KEY ("to_cvtv_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignment_logs" ADD CONSTRAINT "lead_assignment_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignment_logs" ADD CONSTRAINT "lead_assignment_logs_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
