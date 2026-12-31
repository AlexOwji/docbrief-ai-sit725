/**
 * The single shared Prisma database client for the server.
 *
 * Every part of the app that needs the database (e.g. the save API and the
 * Library page) should get its client from `getPrismaClient()` here, rather
 * than creating its own. This file:
 *
 * - can only run on the server: the "server-only" import below makes the
 *   Next.js build fail if browser code ever imports it, so the database
 *   address and password can never end up in the browser (SRS NFR-01);
 * - creates the client lazily, on first use, so builds and tests that never
 *   touch the database do not need DATABASE_URL;
 * - reuses one client (and therefore one connection pool) for the whole
 *   server process, including across hot reloads in development, so we do
 *   not open a new set of database connections every time a file is saved.
 *
 * Related SRS items: section 4.1 (PostgreSQL via Prisma, server-side only),
 * NFR-01, NFR-04 (database access kept in its own module).
 */
import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

// Relative import (instead of the "@/..." alias) so Node scripts can also
// load this file, not only the Next.js bundler.
import { PrismaClient } from "../../generated/prisma/client.ts";

/**
 * Connection pool settings passed to the PostgreSQL driver (node-postgres).
 *
 * - max: the most connections this server process keeps open at once. Ten is
 *   the driver's default and is plenty for a single-user demo.
 * - connectionTimeoutMillis: how long to wait for a connection before giving
 *   up. The driver's default is 0, meaning "wait forever", which would make a
 *   page hang instead of showing an error when the database is down
 *   (SRS FR-08, NFR-02). Five seconds fails quickly but tolerates a slow start.
 * - idleTimeoutMillis: close connections that have been unused for this long,
 *   so idle connections do not pile up.
 */
const POOL_SETTINGS = {
  max: 10,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
} as const;

/**
 * Where the client is cached between calls. We attach it to `globalThis`
 * because Next.js re-runs modules on every hot reload in development; a
 * module-level variable would be reset each time, opening new connections.
 */
const globalForPrisma = globalThis as typeof globalThis & {
  docbriefPrisma?: PrismaClient;
};

/**
 * Returns the shared Prisma client, creating it the first time it is needed.
 *
 * Throws a clear error if DATABASE_URL is not configured. Route handlers
 * should catch errors and turn them into a safe response, so this message is
 * logged on the server rather than shown to users.
 */
export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.docbriefPrisma) {
    return globalForPrisma.docbriefPrisma;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and set the PostgreSQL connection string (see README: Database setup).",
    );
  }

  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString, ...POOL_SETTINGS }),
    // Only warnings and errors are logged, so the terminal stays readable and
    // document text from queries is never printed to the logs.
    log: ["warn", "error"],
  });

  globalForPrisma.docbriefPrisma = client;
  return client;
}
