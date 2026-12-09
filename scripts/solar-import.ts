// Manual import of captured vendor data into the `solar` schema. Idempotent: re-running adds no rows.
// Usage: bun scripts/solar-import.ts [--dry-run] [--force] [--samples .local/samples] [--esenz .local/esenz]
import fs from 'node:fs';
import path from 'node:path';
import { loadLocalEnv, solarPool } from '../src/solar/db.ts';
import { ingestBatch, sha256 } from '../src/solar/ingest.ts';
import { parseStuderResponse, STUDER_STATIONS } from '../src/solar/adapters/studer.ts';
import { parseEsenz } from '../src/solar/adapters/esenz.ts';
import type { NormalizedBatch } from '../src/solar/types.ts';

loadLocalEnv();
const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const dry = process.argv.includes('--dry-run'), force = process.argv.includes('--force');
const samples = arg('--samples', '.local/samples'), esenz = arg('--esenz', '.local/esenz');

const jobs: { label: string; batch: NormalizedBatch; digest: string }[] = [];

// Studer: the station is not inside the payload, so it comes from the filename and is validated against station-summary.json.
const summary: any[] = JSON.parse(fs.readFileSync(path.join(samples, 'station-summary.json'), 'utf8'));
for (const f of fs.readdirSync(samples).filter((x) => /^sv\d{2}-.*\.json$/.test(x)).sort()) {
  const station = `SV-${f.slice(2, 4)}`;
  const raw = fs.readFileSync(path.join(samples, f));
  const body = JSON.parse(raw.toString('utf8'));
  const ref = summary.find((s) => s.station === station);
  const d = body.data;
  if (!ref || ref.solar !== d.eAllSolar || ref.load !== d.eAllConsumer || ref.external !== d.eAllSrcConsumed) throw new Error(`${f}: payload does not match station-summary for ${station}; refusing to import under that station`);
  jobs.push({ label: `studer ${station} (${f})`, batch: parseStuderResponse(body, station, f), digest: sha256(raw) });
}
const missing = Object.keys(STUDER_STATIONS).filter((s) => !jobs.some((j) => j.batch.sites[0]?.code === s));
if (missing.length) console.warn(`No capture for: ${missing.join(', ')}`);

// eSenz: dashboard + graph. No capture timestamp exists in the payload; file mtime is the capture time.
const dashPath = path.join(esenz, 'megawatt-dashboard-live.json'), graphPath = path.join(esenz, 'megawatt-graph-live.json');
const dashRaw = fs.readFileSync(dashPath), graphRaw = fs.readFileSync(graphPath);
jobs.push({
  label: 'esenz Devangonthi (dashboard+graph)',
  batch: parseEsenz(JSON.parse(dashRaw.toString('utf8')), JSON.parse(graphRaw.toString('utf8')), 'megawatt-dashboard-live.json + megawatt-graph-live.json', fs.statSync(dashPath).mtime, 'dashboard file mtime (payload has no capture timestamp)'),
  digest: sha256(dashRaw, graphRaw),
});

if (dry) { for (const j of jobs) console.log(j.label, { daily: j.batch.daily.length, inverter: j.batch.inverter.length, string: j.batch.string.length, quality: j.batch.quality.length }); process.exit(0); }

const pool = solarPool();
let written = 0, skipped = 0;
for (const j of jobs) {
  const r = await ingestBatch(pool, j.batch, j.digest, { force });
  r.skipped ? skipped++ : written++;
  console.log(`${r.skipped ? 'skip ' : 'write'} run#${r.runId} ${j.label}`);
}
console.log(`\nruns written: ${written}, already imported (no-op): ${skipped}`);
const tables = ['organizations', 'sites', 'systems', 'devices', 'collection_runs', 'daily_energy', 'period_summaries', 'plant_telemetry', 'system_telemetry', 'inverter_telemetry', 'string_telemetry', 'weather_telemetry', 'data_quality_records', 'fault_events'];
for (const t of tables) console.log(t.padEnd(22), (await pool.query(`SELECT count(*)::int n FROM solar.${t}`)).rows[0].n);
await pool.end();
