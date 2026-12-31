/**
 * Configuration for the Prisma command-line tool (`npx prisma ...` and the
 * `npm run db:*` scripts). The Next.js app itself does not read this file.
 *
 * It tells Prisma:
 * - where our database schema is (prisma/schema.prisma)
 * - where to keep migration files (prisma/migrations)
 * - how to connect to the database (the DATABASE_URL environment variable)
 */
import nextEnv from "@next/env";
import { defineConfig } from "prisma/config";

// Load environment variables from the same files Next.js uses (.env.local,
// .env.development, .env, ...) so the Prisma CLI and the app always connect to
// the same database. Without this, Prisma would not see .env.local.
// @next/env is a CommonJS package, so we read loadEnvConfig from its default
// export (recommended in the Next.js environment variables guide).
nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Read directly from process.env rather than Prisma's env() helper, which
    // throws when the variable is missing. That way `prisma generate` (run
    // automatically after `npm install`) still works on a fresh clone that has
    // no .env.local yet. Commands that really need the database, such as
    // migrations, will report a clear connection error instead.
    url: process.env.DATABASE_URL ?? "",
  },
});
