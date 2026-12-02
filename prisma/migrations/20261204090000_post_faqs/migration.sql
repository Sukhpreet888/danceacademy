-- Teacher-written quick questions per class (instant answers without an AI key)
ALTER TABLE "market_posts" ADD COLUMN "faqs" JSONB NOT NULL DEFAULT '[]';
