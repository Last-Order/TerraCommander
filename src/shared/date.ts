import dayjs, { type ConfigType, type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc.js';

dayjs.extend(utc);

export { dayjs, type ConfigType, type Dayjs };

const MIN_ISO_YEAR = 0;
const MAX_ISO_YEAR = 9999;

/** Returns the current instant via `Date.now()` so both real and mocked clocks stay consistent. */
export function now(): Dayjs {
  return dayjs(Date.now());
}

/** Returns the current UTC timestamp as an ISO-8601 string. */
export function nowIso(): string {
  return now().toISOString();
}

/** Converts a valid date-like value within 4-digit UTC year bounds to an ISO-8601 timestamp. */
export function toIsoTimestamp(value: ConfigType): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string' && value.trim().length === 0) return undefined;
  const parsed = dayjs.utc(value);
  if (!parsed.isValid()) return undefined;
  const year = parsed.year();
  if (year < MIN_ISO_YEAR || year > MAX_ISO_YEAR) return undefined;
  return parsed.toISOString();
}

/** Extracts a normalized UTC calendar date (`YYYY-MM-DD`) from a date or timestamp string. */
export function toIsoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  const parsed = dayjs.utc(trimmed);
  if (!parsed.isValid()) return undefined;
  const year = parsed.year();
  if (year < MIN_ISO_YEAR || year > MAX_ISO_YEAR) return undefined;
  return parsed.format('YYYY-MM-DD');
}

/** Parses a date/timestamp string into epoch milliseconds, or `undefined` when missing or invalid. */
export function parseTimestampMs(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  const parsed = dayjs(trimmed);
  return parsed.isValid() ? parsed.valueOf() : undefined;
}
