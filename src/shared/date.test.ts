import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayjs, now, nowIso, parseTimestampMs, toIsoDate, toIsoTimestamp } from './date';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('date helpers', () => {
  it('reads current time consistently with mocked clocks', () => {
    const fixedMs = dayjs.utc('2026-12-08T01:02:03.456Z').valueOf();
    vi.spyOn(Date, 'now').mockReturnValue(fixedMs);

    expect(now().valueOf()).toBe(fixedMs);
    expect(nowIso()).toBe('2026-12-08T01:02:03.456Z');
  });

  it('normalizes valid values within 4-digit UTC years to ISO timestamps', () => {
    const valid = dayjs.utc('2026-01-02T03:04:06.000Z').toDate();
    const negativeYear = dayjs.utc('0000-01-01T00:00:00.000Z').subtract(1, 'year').toDate();
    const fiveDigitYear = dayjs.utc('9999-12-31T23:59:59.000Z').add(1, 'year').toDate();

    expect(toIsoTimestamp(valid)).toBe('2026-01-02T03:04:06.000Z');
    expect(toIsoTimestamp('2026-01-02T03:04:06Z')).toBe('2026-01-02T03:04:06.000Z');
    expect(toIsoTimestamp(undefined)).toBeUndefined();
    expect(toIsoTimestamp(null)).toBeUndefined();
    expect(toIsoTimestamp('   ')).toBeUndefined();
    expect(toIsoTimestamp('not-a-date')).toBeUndefined();
    expect(toIsoTimestamp(negativeYear)).toBeUndefined();
    expect(toIsoTimestamp(fiveDigitYear)).toBeUndefined();
  });

  it('extracts normalized UTC calendar dates', () => {
    expect(toIsoDate('2026-12-08')).toBe('2026-12-08');
    expect(toIsoDate('  2026-12-08T00:00:00.000Z  ')).toBe('2026-12-08');
    expect(toIsoDate('2026-12-08T23:30:00-05:00')).toBe('2026-12-09');
    expect(toIsoDate(undefined)).toBeUndefined();
    expect(toIsoDate('')).toBeUndefined();
    expect(toIsoDate('not-a-date')).toBeUndefined();
  });

  it('parses timestamps to epoch milliseconds', () => {
    expect(parseTimestampMs('2026-01-02T03:04:05.000Z')).toBe(
      dayjs.utc('2026-01-02T03:04:05.000Z').valueOf(),
    );
    expect(parseTimestampMs(undefined)).toBeUndefined();
    expect(parseTimestampMs('   ')).toBeUndefined();
    expect(parseTimestampMs('not-a-date')).toBeUndefined();
  });
});
