-- Image storage in Postgres (used on serverless hosts). Public assets: no tenant data, no RLS.
CREATE TABLE "stored_files" (
    "key" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("key")
);
ALTER TABLE "stored_files" ADD CONSTRAINT stored_files_size_chk CHECK ("size" > 0 AND "size" <= 2097152);
GRANT SELECT, INSERT ON "stored_files" TO batchwise_runtime;
