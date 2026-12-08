import 'dayjs/locale/ja.js';
import 'dayjs/locale/zh-cn.js';
import localizedFormat from 'dayjs/plugin/localizedFormat.js';
import { dayjs } from '@shared/date';

dayjs.extend(localizedFormat);

function resolveDayjsLocale(locale?: string): string {
  const normalized = locale?.toLowerCase();
  if (normalized === 'zh-cn' || normalized?.startsWith('zh')) return 'zh-cn';
  if (normalized === 'ja' || normalized?.startsWith('ja-')) return 'ja';
  return 'en';
}

export function formatDateTime(value: number | string, locale?: string): string {
  const parsed = dayjs(value);
  if (!parsed.isValid()) return '—';
  return parsed.locale(resolveDayjsLocale(locale)).format('lll');
}
