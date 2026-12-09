/** Normalized batch produced by vendor adapters and consumed by ingest. No vendor-specific shapes cross this boundary. */
/** stale = last-known counter from a device that is not communicating. */
export type Quality = 'good' | 'missing' | 'comm_error' | 'suspect' | 'implausible' | 'stale';
export type Severity = 'info' | 'warning' | 'error';

export interface Obs {
  metric: string;
  measuredAt: Date;
  value: number | null; // NULL = no valid measurement (never 0 as a stand-in)
  valueText?: string | null;
  unit: string;
  quality: Quality;
}

export interface SiteSpec {
  code: string; name: string; vendor: 'studer' | 'esenz'; kind: 'distributed_station' | 'central_plant';
  vendorSiteRef: string; capacityWp: number | null; capacitySource: string | null; attributes: Record<string, unknown>;
}
export interface SystemSpec {
  siteCode: string; code: string; name: string; vendorSystemRef: string;
  capacityWp: number | null; capacitySource: string | null; commissionedOn: string | null; attributes: Record<string, unknown>;
}
export interface DeviceSpec {
  systemCode: string; type: 'inverter' | 'string'; ref: string; displayName: string; ratedW: number | null; attributes: Record<string, unknown>;
}
export interface DailyRow { systemCode: string; date: string; metric: 'solar_generation' | 'consumption' | 'external_energy'; value: number | null; unit: 'kWh'; quality: Quality }
export interface PeriodRow { systemCode: string; start: string; end: string; metric: string; value: number | null; unit: string; quality: Quality }
export interface PlantObs extends Obs { siteCode: string }
export interface SystemObs extends Obs { systemCode: string }
export interface DeviceObs extends Obs { systemCode: string; ref: string }
export interface WeatherObs extends Obs { siteCode: string; systemCode: string | null }
export interface QualityRecord {
  siteCode?: string; systemCode?: string; deviceRef?: { type: 'inverter' | 'string'; ref: string };
  rule: string; severity: Severity; subject: string; message: string; details: Record<string, unknown>;
}
export interface FaultRow {
  siteCode: string; systemCode: string | null; deviceRef: string | null; type: 'communication_error' | 'vendor_alarm' | 'unrecognized_status';
  code: string; message: string; observedAt: Date;
}

export interface NormalizedBatch {
  source: 'studer' | 'esenz';
  sourceLabel: string;
  capturedAt: Date | null;
  captureTimeBasis: string;
  sites: SiteSpec[]; systems: SystemSpec[]; devices: DeviceSpec[];
  daily: DailyRow[]; periods: PeriodRow[];
  plant: PlantObs[]; system: SystemObs[]; inverter: DeviceObs[]; string: DeviceObs[]; weather: WeatherObs[];
  quality: QualityRecord[]; faults: FaultRow[];
}

export const emptyBatch = (source: 'studer' | 'esenz', sourceLabel: string, capturedAt: Date | null, captureTimeBasis: string): NormalizedBatch => ({
  source, sourceLabel, capturedAt, captureTimeBasis,
  sites: [], systems: [], devices: [], daily: [], periods: [],
  plant: [], system: [], inverter: [], string: [], weather: [], quality: [], faults: [],
});

/** Vendor numeric: '', '-', null, NaN => null (a missing measurement is never coerced to 0). */
export function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/,/g, '');
  if (s === '' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export const round = (n: number, dp = 6) => Math.round(n * 10 ** dp) / 10 ** dp;

/** One eSenz plant. Registering a new plant means adding an entry to config/solar-plants.json; no adapter change. */
export interface EsenzPlantConfig {
  /** Site code, e.g. DEVANGONTHI. Unique across the fleet. */
  code: string;
  name: string;
  /** Prefix for system codes (`<prefix>-<vendor system id>`); must be unique per plant so system codes never collide. */
  systemPrefix: string;
}
