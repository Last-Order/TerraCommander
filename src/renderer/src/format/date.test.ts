import { describe, expect, it } from 'vitest';
import { dayjs } from '@shared/date';
import { formatDateTime } from './date';

describe('formatDateTime', () => {
  it('formats timestamps using the matching dayjs locale', () => {
    const timestamp = dayjs.utc('2026-01-02T03:04:05.000Z').valueOf();

    expect(formatDateTime(timestamp, 'en')).toBe(dayjs(timestamp).locale('en').format('lll'));
    expect(formatDateTime(timestamp, 'zh-CN')).toBe(dayjs(timestamp).locale('zh-cn').format('lll'));
    expect(formatDateTime(timestamp, 'ja')).toBe(dayjs(timestamp).locale('ja').format('lll'));
    expect(formatDateTime(timestamp)).toBe(dayjs(timestamp).locale('en').format('lll'));
  });

  it('returns an em dash for invalid inputs', () => {
    expect(formatDateTime('not-a-date', 'en')).toBe('—');
  });
});
