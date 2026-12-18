-- A teacher's own meeting link for one weekly time slot (e.g. Mon 5–6 pm). Additive; empty = not set.
ALTER TABLE "teacher_slots" ADD COLUMN "meetingUrl" TEXT;
