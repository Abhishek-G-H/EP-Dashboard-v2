// Applies migrations/solar/*.sql in order. Checksummed, transactional, additive only.
// Usage: bun scripts/solar-migrate.ts
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadLocalEnv, solarPool } from '../src/solar/db.ts';

loadLocalEnv();
const dir = path.join(process.cwd(), 'migrations', 'solar');
const pool = solarPool({ admin: true });
const client = await pool.connect();
try {
  await client.query('CREATE SCHEMA IF NOT EXISTS solar');
  await client.query(`CREATE TABLE IF NOT EXISTS solar.schema_migrations (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied = new Map((await client.query('SELECT version, checksum FROM solar.schema_migrations')).rows.map((r) => [r.version, r.checksum]));
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    if (applied.has(file)) {
      if (applied.get(file) !== checksum) throw new Error(`Migration ${file} was modified after being applied`);
      console.log(`skip   ${file} (already applied)`);
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO solar.schema_migrations(version, checksum) VALUES ($1,$2)', [file, checksum]);
      await client.query('COMMIT');
      console.log(`apply  ${file}`);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }
} finally {
  client.release();
  await pool.end();
}
