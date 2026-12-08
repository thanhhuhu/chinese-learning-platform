import type { TFunction } from 'i18next';

/** Short human interval for answer buttons and tables: "10 phút", "3 ngày", "2 tháng". */
export function formatInterval(seconds: number, t: TFunction): string {
  const min = seconds / 60;
  if (min < 1) return t('interval.now');
  if (min < 60) return t('interval.minutes', { count: Math.round(min) });
  const h = min / 60;
  if (h < 24) return t('interval.hours', { count: Math.round(h) });
  const d = h / 24;
  if (d < 30) return t('interval.days', { count: Math.round(d) });
  if (d < 365) return t('interval.months', { count: Math.round((d / 30) * 10) / 10 });
  return t('interval.years', { count: Math.round((d / 365) * 10) / 10 });
}

export function localeFor(lang: string) {
  return lang === 'vi' ? 'vi-VN' : lang === 'zh' ? 'zh-CN' : 'en-US';
}

/** Relative date for "next review": "hôm nay 14:30", or a short date. */
export function formatWhen(iso: string | null, lang: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(localeFor(lang), { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}
