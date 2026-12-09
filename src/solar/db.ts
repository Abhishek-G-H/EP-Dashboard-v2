import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

/** Load .local/runtime.env without overriding variables already set by the launcher. Never logs values. */
export function loadLocalEnv(root = process.cwd()) {
  const f = path.join(root, '.local', 'runtime.env');
  if (fs.existsSync(f)) dotenv.config({ path: f, override: false });
}

let pool: pg.Pool | undefined;

/** Dedicated pool for the `solar` schema (separate from the legacy public-schema pool). */
export function solarPool(opts: { admin?: boolean } = {}): pg.Pool {
  if (pool && !opts.admin) return pool;
  const e = process.env;
  const p = new pg.Pool({
    host: e.SQL_HOST?.trim() || '127.0.0.1',
    port: e.SQL_PORT ? parseInt(e.SQL_PORT, 10) : 5432,
    user: opts.admin ? e.SQL_ADMIN_USER || e.SQL_USER : e.SQL_USER,
    password: opts.admin ? e.SQL_ADMIN_PASSWORD || e.SQL_PASSWORD : e.SQL_PASSWORD,
    database: e.SQL_DB_NAME?.trim(),
    max: 5,
    connectionTimeoutMillis: 10000,
  });
  p.on('error', (err) => console.error('solar pool error:', err.message));
  if (!opts.admin) pool = p;
  return p;
}
