-- Student sign-up: parent's phone, verified email, and pending sign-ups waiting for the email code.
ALTER TABLE "users" ADD COLUMN "parentPhone" TEXT;
ALTER TABLE "users" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

CREATE TABLE "signup_codes" (
    "id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "parentPhone" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sends" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "signup_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "signup_codes_email_key" ON "signup_codes"("email");

ALTER TABLE "signup_codes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY sc_read ON "signup_codes" FOR SELECT USING (app_platform());
CREATE POLICY sc_write ON "signup_codes" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "signup_codes" TO batchwise_runtime;
