import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { databaseFetch } from "./availability.js";
import * as schema from "./schema.js";

// Applies to every Neon HTTP client in the process, including the runtime store.
neonConfig.fetchFunction = databaseFetch;

const databaseUrl =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  "";

export function createDbClient() {
  if (!databaseUrl) {
    throw new Error(
      "Database URL is not configured. Set DATABASE_URL or POSTGRES_URL.",
    );
  }

  const sql = neon(databaseUrl);
  return drizzle(sql, { schema });
}

export type DbClient = ReturnType<typeof createDbClient>;
