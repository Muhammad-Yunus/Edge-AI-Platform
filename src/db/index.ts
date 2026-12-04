import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.ts';

declare global {
  var _remotePgPool: Pool | undefined;
}

export const isDbConfigured = Boolean(
  process.env.DB_HOST?.trim() &&
    process.env.DB_NAME?.trim() &&
    process.env.DB_USER?.trim()
);

export type AppDatabase = NodePgDatabase<typeof schema>;

let poolInstance: Pool | null = null;
let dbInstance: AppDatabase | null = null;

if (isDbConfigured) {
  if (!global._remotePgPool) {
    const sslEnabled = process.env.DB_SSL === 'true';
    global._remotePgPool = new Pool({
      host: process.env.DB_HOST!.trim(),
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME!.trim(),
      user: process.env.DB_USER!.trim(),
      password: process.env.DB_PASSWORD || '',
      ssl: sslEnabled ? { rejectUnauthorized: false } : false,
      max: 15,
      connectionTimeoutMillis: 15000,
    });

    global._remotePgPool.on('error', (err) => {
      console.error('[DB] Unexpected error on remote PostgreSQL pool:', err);
    });
  }

  poolInstance = global._remotePgPool;
  dbInstance = drizzle(poolInstance, { schema });

  console.log(
    `[DB] Configured remote PostgreSQL via Drizzle ORM (${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME})`
  );
} else {
  console.warn(
    '[DB] Remote PostgreSQL env vars not set (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD). Server will stay online in awaiting-config state.'
  );
}

const unconfiguredDbProxy = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    if (prop === 'then') return undefined;
    throw new Error(
      'Remote PostgreSQL is not configured. Set DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.'
    );
  },
});

export const pool = poolInstance;
export const db: AppDatabase = dbInstance ?? unconfiguredDbProxy;

export function getDbTargetLabel(): string {
  if (!isDbConfigured) return 'remote-postgresql (not configured)';
  return `postgresql-remote (${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME})`;
}

export async function execRawDdl(sqlText: string): Promise<void> {
  if (!poolInstance) {
    throw new Error(
      'Remote PostgreSQL is not configured. Set DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.'
    );
  }
  await poolInstance.query(sqlText);
}
