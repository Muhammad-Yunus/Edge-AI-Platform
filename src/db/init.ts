import { db, isDbConfigured, pool } from './index.ts';
import { users } from './schema/index.ts';
import { runSchemaMigrations } from './migrate.ts';
import { seedInitialData } from './seed.ts';

export interface DbState {
  configured: boolean;
  connected: boolean;
  initialized: boolean;
  error: string | null;
}

const dbState: DbState = {
  configured: isDbConfigured,
  connected: false,
  initialized: false,
  error: isDbConfigured
    ? null
    : 'Remote PostgreSQL credentials not configured (set DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD).',
};

let initInFlight: Promise<DbState> | null = null;

export function getDbState(): DbState {
  return { ...dbState };
}

export async function initializeDatabase(): Promise<DbState> {
  if (dbState.initialized) return getDbState();
  if (initInFlight) return initInFlight;

  initInFlight = (async () => {
    if (!isDbConfigured || !pool) {
      dbState.configured = false;
      dbState.connected = false;
      dbState.initialized = false;
      dbState.error =
        'Remote PostgreSQL credentials not configured (set DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD).';
      return getDbState();
    }

    try {
      await pool.query('SELECT 1');
      dbState.connected = true;

      await runSchemaMigrations();

      const existingUsers = await db.select().from(users);
      if (existingUsers.length === 0) {
        await seedInitialData();
      }

      dbState.initialized = true;
      dbState.error = null;
      console.log('[DB] Remote PostgreSQL schema verified & ready');
    } catch (err) {
      const msg = (err as Error).message || 'Unknown PostgreSQL connection error';
      dbState.connected = false;
      dbState.initialized = false;
      dbState.error = msg;
      console.error('[DB] Remote PostgreSQL initialization failed:', msg);
    } finally {
      initInFlight = null;
    }

    return getDbState();
  })();

  return initInFlight;
}
