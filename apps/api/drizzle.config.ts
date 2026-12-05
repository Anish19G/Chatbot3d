import { defineConfig } from "drizzle-kit";

/** drizzle-kit reads this to generate SQL migrations from src/db/schema.ts. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://omni:omni@localhost:5432/omni",
  },
  strict: true,
});
