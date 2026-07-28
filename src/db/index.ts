import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

declare global {
  var _postgresPool: pg.Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST?.trim() || 'localhost';
    const user = process.env.SQL_USER?.trim() || 'postgres';
    const password = process.env.SQL_PASSWORD || '';
    const database = process.env.SQL_DB_NAME?.trim() || 'postgres';
    const port = process.env.SQL_PORT ? parseInt(process.env.SQL_PORT, 10) : 5432;

    global._postgresPool = new Pool({
      host,
      user,
      password,
      database,
      port,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
