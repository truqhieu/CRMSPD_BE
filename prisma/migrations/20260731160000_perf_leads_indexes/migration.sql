-- Speed up lead list / filter / TBP / duplicate queues
CREATE INDEX IF NOT EXISTS "leads_duplicate_of_lead_id_idx" ON "leads"("duplicate_of_lead_id");
CREATE INDEX IF NOT EXISTS "leads_pending_transfer_to_id_idx" ON "leads"("pending_transfer_to_id");
CREATE INDEX IF NOT EXISTS "leads_source_name_idx" ON "leads"("source_name");
CREATE INDEX IF NOT EXISTS "leads_current_tag_code_idx" ON "leads"("current_tag_code");
CREATE INDEX IF NOT EXISTS "leads_purchase_status_idx" ON "leads"("purchase_status");
CREATE INDEX IF NOT EXISTS "leads_appointment_status_idx" ON "leads"("appointment_status");
CREATE INDEX IF NOT EXISTS "leads_assigned_cvtv_id_data_date_idx" ON "leads"("assigned_cvtv_id", "data_date" DESC);
CREATE INDEX IF NOT EXISTS "leads_page_staff_id_data_date_idx" ON "leads"("page_staff_id", "data_date" DESC);
CREATE INDEX IF NOT EXISTS "leads_duplicate_of_lead_id_data_date_idx" ON "leads"("duplicate_of_lead_id", "data_date" DESC);
CREATE INDEX IF NOT EXISTS "leads_is_duplicate_duplicate_of_lead_id_idx" ON "leads"("is_duplicate", "duplicate_of_lead_id");
CREATE INDEX IF NOT EXISTS "leads_pending_transfer_to_id_updated_at_idx" ON "leads"("pending_transfer_to_id", "updated_at" DESC);

CREATE INDEX IF NOT EXISTS "lead_phones_normalized_phone_is_primary_idx" ON "lead_phones"("normalized_phone", "is_primary");

CREATE INDEX IF NOT EXISTS "lead_assignment_logs_approval_status_kind_idx" ON "lead_assignment_logs"("approval_status", "kind");

CREATE INDEX IF NOT EXISTS "users_role_code_is_active_idx" ON "users"("role_code", "is_active");
CREATE INDEX IF NOT EXISTS "users_is_active_full_name_idx" ON "users"("is_active", "full_name");
