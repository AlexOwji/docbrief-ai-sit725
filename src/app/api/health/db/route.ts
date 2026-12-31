/**
 * GET /api/health/db
 *
 * A simple "is the database reachable?" check for developers and tools.
 * It runs the cheapest possible query (SELECT 1) through the shared Prisma
 * client and reports the result:
 *
 *   200 { "status": "ok", "database": "reachable", "latencyMs": 3 }
 *   503 { "status": "error", "database": "unreachable" }
 *
 * Uses:
 * - confirming local setup works after following the README;
 * - a future Docker health check (Sprint 2 Docker Compose task);
 * - showing that only the server talks to the database (SRS NFR-01): the
 *   browser calls this route, never PostgreSQL directly.
 *
 * It never returns error details, connection strings or stack traces; those
 * are logged on the server only.
 */
import { connection } from "next/server";

import { getPrismaClient } from "../../../../lib/db/prisma.ts";

/** Responses must never be cached: each request should check the database again. */
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(): Promise<Response> {
  // With Cache Components enabled, Next.js may try to prerender GET routes at
  // build time. connection() tells it to wait for a real request instead, so
  // the database is checked when someone calls the route, not during the build.
  await connection();

  try {
    const startedAt = performance.now();
    await getPrismaClient().$queryRaw`SELECT 1`;
    const latencyMs = Math.round(performance.now() - startedAt);

    return Response.json(
      { status: "ok", database: "reachable", latencyMs },
      { headers: NO_STORE },
    );
  } catch (error) {
    // Keep the real reason (e.g. connection refused, missing DATABASE_URL) in
    // the server log for developers; the response stays generic.
    console.error("Database health check failed:", error);

    return Response.json(
      { status: "error", database: "unreachable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
