import { describe, test, expect } from 'bun:test';
import { classifyInverter, freshness, istDate, addDays } from '../../src/solar/status.ts';

const base = { powerKw: 12, powerQuality: 'good', statusText: '', hasAlarm: false, hasUnrecognized: false };
describe('classifyInverter distinguishes zero, missing, comm failure, alarms', () => {
  test('producing / zero_output / missing', () => {
    expect(classifyInverter(base)).toBe('producing');
    expect(classifyInverter({ ...base, powerKw: 0 })).toBe('zero_output');
    expect(classifyInverter({ ...base, powerKw: null })).toBe('missing');
  });
  test('communication failure wins even when the vendor value is 0', () => {
    expect(classifyInverter({ ...base, powerKw: 0, powerQuality: 'comm_error' })).toBe('comm_failure');
    expect(classifyInverter({ ...base, powerKw: null, statusText: 'Communication Error' })).toBe('comm_failure');
    expect(classifyInverter({ ...base, powerQuality: 'comm_error', hasAlarm: true })).toBe('comm_failure');
  });
  test('vendor alarm and unrecognized status are reported, never "confirmed"', () => {
    expect(classifyInverter({ ...base, hasAlarm: true })).toBe('vendor_alarm');
    expect(classifyInverter({ ...base, hasUnrecognized: true })).toBe('unrecognized_status');
    expect(classifyInverter({ ...base, hasAlarm: true, hasUnrecognized: true })).toBe('vendor_alarm');
  });
});
describe('freshness and IST helpers', () => {
  const now = new Date('2026-12-09T07:00:00Z');
  test('stale threshold is on the measurement time', () => {
    expect(freshness(null, now)).toEqual({ ageMinutes: null, stale: true });
    expect(freshness(new Date('2026-12-09T06:31:00Z'), now).stale).toBe(false);
    expect(freshness(new Date('2026-12-09T06:29:00Z'), now).stale).toBe(true);
  });
  test('istDate crosses midnight at 18:30 UTC; addDays handles month/year ends', () => {
    expect(istDate(new Date('2026-12-08T19:00:00Z'))).toBe('2026-12-09');
    expect(istDate(new Date('2026-12-08T18:00:00Z'))).toBe('2026-12-08');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });
});
