/**
 * Shared set-up for the database tests in tests/db/.
 *
 * These tests talk to a real PostgreSQL database, so they are kept apart from
 * the fast unit tests (`npm test`) and run with `npm run test:db`. Their file
 * names end in ".db-test.mjs" (not ".test.mjs") so `npm test` never picks
 * them up by accident.
 *
 * Safety: the tests delete every row in the documents table before each test.
 * To make sure that can never happen to the development database, the
 * connection string must point at a database whose name ends in "_test".
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";

import nextEnv from "@next/env";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../src/generated/prisma/client.ts";

/** Matches the second database created by docker/postgres/initdb/. */
const DEFAULT_TEST_DATABASE_URL =
  "postgresql://docbrief:docbrief_dev_only@localhost:5432/docbrief_ai_test";

/**
 * Returns the test database connection string: TEST_DATABASE_URL from the
 * environment or .env.local if set, otherwise the Docker default.
 * Throws if the database name does not end in "_test".
 */
export function getTestDatabaseUrl() {
  // Read .env.local the same way Next.js and prisma.config.ts do.
  nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error: console.error });

  const url = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DATABASE_URL;
  const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));

  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to run database tests against "${databaseName}": the tests delete data, so the database name must end in "_test". Check TEST_DATABASE_URL.`,
    );
  }
  return url;
}

/**
 * Brings the test database up to date by running `prisma migrate deploy`
 * (the same command teammates use after pulling), so the tests always check
 * the committed migrations rather than a hand-made table.
 */
export function applyMigrations(url) {
  const prismaCli = path.resolve("node_modules/prisma/build/index.js");
  const result = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });

  if (result.status !== 0) {
    throw new Error(
      `prisma migrate deploy failed. Is the database running (npm run db:up)?\n${result.stdout}\n${result.stderr}`,
    );
  }
}

/**
 * Creates a Prisma client for the test database. The tests use the generated
 * client directly instead of src/lib/db/prisma.ts, because that file is
 * server-only and always uses DATABASE_URL (the development database).
 */
export function createTestClient(url) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

/**
 * SHA-256 fingerprint of a text, written exactly the way the save API will
 * compute source_hash in Node.
 */
export function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * A valid saved analysis. Pass overrides to change single fields; the
 * fingerprint follows originalText automatically unless sourceHash is given.
 */
export function validDocument(overrides = {}) {
  const originalText = overrides.originalText ?? "Week 3 lecture notes on photosynthesis.";
  return {
    title: "Week 3 lecture",
    sourceType: "text",
    originalFilename: null,
    summary: "Plants turn light, water and carbon dioxide into sugar and oxygen.",
    keyPoints: ["Light is absorbed by chlorophyll", "Water is split", "Glucose is produced"],
    keywords: ["photosynthesis", "chlorophyll", "glucose"],
    category: "Lecture notes",
    ...overrides,
    originalText,
    sourceHash: overrides.sourceHash ?? sha256Hex(originalText),
  };
}

/**
 * Collects everything an error says about itself (message plus Prisma's
 * `meta`, which holds the original PostgreSQL error), so tests can check which
 * database rule rejected a row.
 */
export function describeError(error) {
  return `${error?.message ?? ""} ${JSON.stringify(error?.meta ?? {})}`;
}
