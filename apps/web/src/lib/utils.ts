import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(seconds: number, lang: string): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (lang === 'vi') return h ? `${h} giờ ${m} phút` : `${m} phút`;
  if (lang === 'zh') return h ? `${h}小时${m}分钟` : `${m}分钟`;
  return h ? `${h}h ${m}m` : `${m}m`;
}
