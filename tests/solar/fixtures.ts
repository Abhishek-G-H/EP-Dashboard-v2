import fs from 'node:fs';
import path from 'node:path';
import { parseEsenz } from '../../src/solar/adapters/esenz.ts';
import { parseStuderResponse } from '../../src/solar/adapters/studer.ts';

const root = path.resolve(import.meta.dir, '../..');
export const samples = path.join(root, '.local/samples');
export const esenzDir = path.join(root, '.local/esenz');
export const haveFixtures = fs.existsSync(path.join(samples, 'station-summary.json')) && fs.existsSync(path.join(esenzDir, 'megawatt-dashboard-live.json'));
const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));

export const studerFiles = () => fs.readdirSync(samples).filter((f) => /^sv\d{2}-.*\.json$/.test(f)).sort();
export const studerBatches = () => studerFiles().map((f) => {
  const station = `SV-${f.slice(2, 4)}`;
  return { f, station, raw: fs.readFileSync(path.join(samples, f)), body: read(path.join(samples, f)), batch: parseStuderResponse(read(path.join(samples, f)), station, f) };
});
export const summary = () => read(path.join(samples, 'station-summary.json')) as { station: string; solar: number; load: number; external: number; coverage: number }[];
export const CAPTURED = new Date('2026-12-09T06:35:30Z');
export const esenzBatch = () => parseEsenz(read(path.join(esenzDir, 'megawatt-dashboard-live.json')), read(path.join(esenzDir, 'megawatt-graph-live.json')), { code: 'DEVANGONTHI', name: 'Devangonthi', systemPrefix: 'DEV' }, 'fixture', CAPTURED, 'test');
export const esenzRaw = () => [fs.readFileSync(path.join(esenzDir, 'megawatt-dashboard-live.json')), fs.readFileSync(path.join(esenzDir, 'megawatt-graph-live.json'))];
