-- School class (grade 1–12): teachers list the classes they teach; students pick theirs.
ALTER TABLE "teacher_profiles" ADD COLUMN "grades" SMALLINT[] NOT NULL DEFAULT ARRAY[]::SMALLINT[];
ALTER TABLE "student_preferences" ADD COLUMN "grade" SMALLINT;
ALTER TABLE "student_preferences" ADD CONSTRAINT student_pref_grade_chk CHECK ("grade" IS NULL OR "grade" BETWEEN 1 AND 12);
ALTER TABLE "demo_bookings" ADD COLUMN "grade" SMALLINT;
ALTER TABLE "student_teachers" ADD COLUMN "grade" SMALLINT;
