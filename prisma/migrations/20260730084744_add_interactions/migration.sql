-- CreateTable
CREATE TABLE "interactions" (
    "id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "contact_user_id" UUID NOT NULL,
    "disease_name" TEXT,
    "tag_code" TEXT,
    "tag_name" TEXT,
    "note" TEXT,
    "appointment_date" TIMESTAMP(3),
    "appointment_time" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interactions_lead_id_idx" ON "interactions"("lead_id");

-- AddForeignKey
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_contact_user_id_fkey" FOREIGN KEY ("contact_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
