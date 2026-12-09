/** Operational-state classification. Pure functions so the distinctions the UI promises are unit-testable. */
export type EquipmentState = 'producing' | 'zero_output' | 'missing' | 'comm_failure' | 'stale' | 'vendor_alarm' | 'unrecognized_status';

export interface InverterFacts {
  powerKw: number | null;           // NULL when the vendor value is not a valid measurement
  powerQuality: string | null;      // 'comm_error' | 'missing' | 'good' | ...
  statusText: string | null;
  hasAlarm: boolean;                // vendor-reported alarm code present
  hasUnrecognized: boolean;         // status code with no documented meaning
}

/**
 * zero_output  = communicating and reporting a real 0 kW.
 * missing      = no valid measurement and no explanation.
 * comm_failure = vendor says the device is not communicating (its zeros are NOT measurements).
 * stale        = the system last reported long before the capture; its readings are historical, not current.
 * vendor_alarm / unrecognized_status = vendor-reported; never promoted to a confirmed fault by software.
 */
export function classifyInverter(f: InverterFacts): EquipmentState {
  if (f.powerQuality === 'comm_error' || /communication/i.test(f.statusText ?? '')) return 'comm_failure';
  if (f.powerQuality === 'stale') return 'stale';
  if (f.hasAlarm) return 'vendor_alarm';
  if (f.hasUnrecognized) return 'unrecognized_status';
  if (f.powerKw === null) return 'missing';
  if (f.powerKw === 0) return 'zero_output';
  return 'producing';
}

/** Freshness is evaluated at read time against the measurement timestamp, never the ingestion timestamp. */
export function freshness(measuredAt: Date | string | null, now = new Date(), staleAfterMinutes = 30): { ageMinutes: number | null; stale: boolean } {
  if (!measuredAt) return { ageMinutes: null, stale: true };
  const ageMinutes = Math.round((now.getTime() - new Date(measuredAt).getTime()) / 60000);
  return { ageMinutes, stale: ageMinutes > staleAfterMinutes };
}

export const istDate = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
