/* Local seed: wipes the database (owner connection, DIRECT_URL) then loads demo data via the service layer. */
import { PrismaClient } from "@prisma/client";
import { prisma } from "../src/server/db";
import { seedDemo } from "../src/server/seed/demo";

const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

async function wipe() {
  const tables = await owner.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await owner.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

async function main() {
  console.log("Wiping database…");
  await wipe();
  await seedDemo();
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await owner.$disconnect(); await prisma.$disconnect(); });
