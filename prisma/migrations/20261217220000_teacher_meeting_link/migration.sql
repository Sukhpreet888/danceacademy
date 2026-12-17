-- Teacher's own video link (e.g. Zoom), used for all their demos and classes. Empty = the built-in video room.
ALTER TABLE "teacher_profiles" ADD COLUMN "meetingUrl" TEXT;
