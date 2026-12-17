-- Encrypted copy of a staff-set student portal password (AES-256-GCM, key outside the database).
ALTER TABLE "students" ADD COLUMN "portalPasswordEnc" TEXT;
