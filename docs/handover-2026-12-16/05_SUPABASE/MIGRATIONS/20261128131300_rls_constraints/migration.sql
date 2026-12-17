-- ════════════════════════════════════════════════════════════════════
-- Tenant isolation (Row Level Security), integrity constraints, grants.
-- The application connects as a role that is a member of batchwise_runtime
-- (NOT the table owner, NOT BYPASSRLS). Context is set per transaction with
--   set_config('app.org_id' | 'app.user_id' | 'app.student_id' | 'app.platform', ..., true)
-- A query without context sees no tenant rows (fail closed).
-- ════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION app_student_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.student_id', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION app_platform() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $$;

-- Plain organisation-owned tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organisation_settings','roles','role_permissions','invitations','services','batches',
    'batch_staff','class_schedules','class_sessions','calendar_events','fee_plans','invoice_items'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_platform() OR "organisationId" = app_org_id())
      WITH CHECK (app_platform() OR "organisationId" = app_org_id())$p$, t);
  END LOOP;
END $$;

-- Student-owned tables: additionally restricted to the current student in portal context
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'student_guardians','enrolments','fee_invoices','payments','attendance','notification_preferences','demo_bookings'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_platform() OR ("organisationId" = app_org_id()
             AND (app_student_id() IS NULL OR "studentId" = app_student_id())))
      WITH CHECK (app_platform() OR ("organisationId" = app_org_id()
             AND (app_student_id() IS NULL OR "studentId" = app_student_id())))$p$, t);
  END LOOP;
END $$;

-- Payment allocations follow their payment's student via the org check plus app-level joins
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON payment_allocations
  USING (app_platform() OR ("organisationId" = app_org_id() AND (app_student_id() IS NULL OR EXISTS (
     SELECT 1 FROM payments p WHERE p.id = "paymentId" AND p."studentId" = app_student_id()))))
  WITH CHECK (app_platform() OR ("organisationId" = app_org_id() AND app_student_id() IS NULL));

-- Students: org staff see org students; a portal user sees only their own records
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON students
  USING (app_platform()
         OR ("organisationId" = app_org_id() AND (app_student_id() IS NULL OR id = app_student_id()))
         OR ("userId" IS NOT NULL AND "userId" = app_user_id()))
  WITH CHECK (app_platform()
         OR ("organisationId" = app_org_id() AND (app_student_id() IS NULL OR id = app_student_id())));

-- Members: org scope, plus a user can always see their own memberships (org switcher)
ALTER TABLE organisation_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organisation_members
  USING (app_platform() OR "organisationId" = app_org_id() OR "userId" = app_user_id())
  WITH CHECK (app_platform() OR ("organisationId" = app_org_id() AND app_student_id() IS NULL));

-- Notifications: org scope (student-restricted in portal) or personal inbox
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON notifications
  USING (app_platform()
         OR ("recipientUserId" IS NOT NULL AND "recipientUserId" = app_user_id())
         OR ("organisationId" = app_org_id() AND (app_student_id() IS NULL OR "studentId" = app_student_id())))
  WITH CHECK (app_platform()
         OR ("recipientUserId" IS NOT NULL AND "recipientUserId" = app_user_id())
         OR ("organisationId" = app_org_id() AND (app_student_id() IS NULL OR "studentId" = app_student_id())));

-- Templates & announcements: platform rows (NULL org) readable by everyone, writable by platform only
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['notification_templates','announcements'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_read ON %I FOR SELECT
      USING (app_platform() OR "organisationId" IS NULL OR "organisationId" = app_org_id())$p$, t);
    EXECUTE format($p$CREATE POLICY tenant_write ON %I FOR ALL
      USING (app_platform() OR ("organisationId" = app_org_id() AND app_student_id() IS NULL))
      WITH CHECK (app_platform() OR ("organisationId" = app_org_id() AND app_student_id() IS NULL))$p$, t);
  END LOOP;
END $$;

-- Audit logs: append-only for tenants, never visible to students
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON audit_logs FOR SELECT
  USING (app_platform() OR ("organisationId" = app_org_id() AND app_student_id() IS NULL));
CREATE POLICY audit_insert ON audit_logs FOR INSERT
  WITH CHECK (app_platform() OR "organisationId" = app_org_id() OR "organisationId" IS NULL);

-- ───────────── Integrity constraints ─────────────
ALTER TABLE batches ADD CONSTRAINT batches_capacity_chk CHECK (capacity > 0 AND capacity <= 10000);
ALTER TABLE batches ADD CONSTRAINT batches_fee_chk CHECK (fee >= 0);
ALTER TABLE batches ADD CONSTRAINT batches_dates_chk CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
ALTER TABLE batches ADD CONSTRAINT batches_demo_seats_chk CHECK ("demoSeatsPerSession" >= 0);

CREATE UNIQUE INDEX batch_staff_one_primary ON batch_staff ("batchId") WHERE "isPrimary";

ALTER TABLE class_schedules ADD CONSTRAINT schedule_time_chk CHECK ("endTime" > "startTime" AND "startTime" ~ '^[0-2][0-9]:[0-5][0-9]$' AND "endTime" ~ '^[0-2][0-9]:[0-5][0-9]$');
ALTER TABLE class_schedules ADD CONSTRAINT schedule_days_chk CHECK (cardinality("daysOfWeek") > 0 AND "daysOfWeek" <@ ARRAY[0,1,2,3,4,5,6]);

ALTER TABLE class_sessions ADD CONSTRAINT session_time_chk CHECK ("endsAt" > "startsAt");
-- An instructor can never be in two live classes at once; a batch can never have overlapping live classes.
ALTER TABLE class_sessions ADD CONSTRAINT session_instructor_no_overlap
  EXCLUDE USING gist ("instructorId" WITH =, tsrange("startsAt", "endsAt") WITH &&)
  WHERE (status = 'SCHEDULED' AND "instructorId" IS NOT NULL);
ALTER TABLE class_sessions ADD CONSTRAINT session_batch_no_overlap
  EXCLUDE USING gist ("batchId" WITH =, tsrange("startsAt", "endsAt") WITH &&)
  WHERE (status = 'SCHEDULED');

-- Demo bookings: no duplicate live booking per phone & batch; staff never double-booked on custom slots
CREATE UNIQUE INDEX demo_no_duplicate_active ON demo_bookings ("organisationId", "batchId", phone)
  WHERE status IN ('PENDING','CONFIRMED','RESCHEDULED');
ALTER TABLE demo_bookings ADD CONSTRAINT demo_time_chk CHECK ("slotEnd" > "slotStart");
ALTER TABLE demo_bookings ADD CONSTRAINT demo_staff_no_overlap
  EXCLUDE USING gist ("assignedStaffId" WITH =, tsrange("slotStart", "slotEnd") WITH &&)
  WHERE ("sessionId" IS NULL AND "assignedStaffId" IS NOT NULL AND status IN ('PENDING','CONFIRMED','RESCHEDULED'));

CREATE UNIQUE INDEX enrolment_no_duplicate_active ON enrolments ("studentId", "batchId")
  WHERE status IN ('ACTIVE','ON_HOLD');
ALTER TABLE enrolments ADD CONSTRAINT enrolment_amounts_chk CHECK (
  "totalFee" >= 0 AND "registrationFee" >= 0 AND discount >= 0 AND scholarship >= 0
  AND discount + scholarship <= "totalFee" + "registrationFee");

ALTER TABLE payments ADD CONSTRAINT payment_amount_chk CHECK (amount > 0);
ALTER TABLE payments ADD CONSTRAINT refund_link_chk CHECK ((type = 'REFUND') = ("refundOfId" IS NOT NULL));
ALTER TABLE payment_allocations ADD CONSTRAINT allocation_amount_chk CHECK (amount > 0);
ALTER TABLE fee_invoices ADD CONSTRAINT invoice_amounts_chk CHECK (total >= 0 AND "amountPaid" >= 0);

CREATE UNIQUE INDEX notification_templates_platform_key ON notification_templates (key, channel) WHERE "organisationId" IS NULL;
CREATE UNIQUE INDEX notification_templates_org_key ON notification_templates ("organisationId", key, channel) WHERE "organisationId" IS NOT NULL;


-- ───────────── Grants for the runtime role ─────────────
GRANT USAGE ON SCHEMA public TO batchwise_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO batchwise_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO batchwise_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO batchwise_runtime;
-- Audit logs are append-only for the runtime role.
REVOKE UPDATE, DELETE ON audit_logs FROM batchwise_runtime;
