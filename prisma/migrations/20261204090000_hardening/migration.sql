-- Phase 9: hardening and launch.

-- Users can close their account (personal data removed, records kept).
ALTER TYPE "UserStatus" ADD VALUE 'DELETED';
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);
-- A closed account keeps its row (bookings and payments point to it) but no
-- longer has an email or phone.
ALTER TABLE "User" DROP CONSTRAINT "User_phone_or_email";
ALTER TABLE "User" ADD CONSTRAINT "User_phone_or_email"
  CHECK ("phone" IS NOT NULL OR "email" IS NOT NULL OR "deletedAt" IS NOT NULL);

-- Rate limiting counters shared by every app instance.
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "RateLimit_windowStart_idx" ON "RateLimit"("windowStart");

-- The audit log is append-only: the database itself rejects UPDATE, DELETE
-- and TRUNCATE, whatever the application code does.
CREATE OR REPLACE FUNCTION munasaba_audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only (% is not allowed)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditLog_no_update_delete"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION munasaba_audit_log_append_only();

CREATE TRIGGER "AuditLog_no_truncate"
  BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION munasaba_audit_log_append_only();
