import postgres, { type Sql } from 'postgres';
import { env, featureFlags } from '../config/env.js';
import { AppError } from '../lib/errors.js';

let sqlClient: Sql | null = null;

/**
 * Returns a plain PostgreSQL client using `postgres` (no ORM).
 * Column names are mapped from snake_case to camelCase on read so API responses stay consistent.
 */
export function getSql(): Sql {
  if (!featureFlags.dbConfigured || !env.DATABASE_URL) {
    throw new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'Database is not configured yet. Set DATABASE_URL in backend/.env and run npm run db:init.',
    );
  }
  if (!sqlClient) {
    const pgDefault = (postgres as unknown as { default?: typeof postgres }).default;
    const pgFn = typeof pgDefault === 'function' ? pgDefault : postgres;
    sqlClient = pgFn(env.DATABASE_URL, {
      prepare: false, // Works cleanly with both Supabase pooler and direct PostgreSQL
      max: process.env.VERCEL ? 2 : 10,
      idle_timeout: 20,
      connect_timeout: 10,
      transform: {
        column: postgres.toCamel,
      },
    });
  }
  return sqlClient;
}

export async function closeDb(): Promise<void> {
  if (sqlClient) {
    await sqlClient.end({ timeout: 5 });
    sqlClient = null;
  }
}

export type DbClient = Sql;
