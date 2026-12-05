/**
 * Applies pending SQL migrations from ./drizzle to the database.
 * Run with: npm run db:migrate
 */
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";

const url = process.env.DATABASE_URL ?? "postgres://omni:omni@localhost:5432/omni";
const pool = new pg.Pool({ connectionString: url });

try {
  await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
  console.log("✓ Database migrated");
} finally {
  await pool.end();
}
