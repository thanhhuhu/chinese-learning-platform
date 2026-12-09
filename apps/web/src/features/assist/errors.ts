import type { TFunction } from 'i18next';
import { ApiRequestError } from '@/lib/api';

const KNOWN = ['ai_daily_limit', 'ai_busy', 'ai_refused', 'ai_not_configured', 'ai_unavailable'];

/** A message for an AI error, in the UI language. */
export function aiErrorMessage(t: TFunction, err: unknown): string {
  const code = err instanceof ApiRequestError ? err.code : (err as { code?: string } | null)?.code;
  return code && KNOWN.includes(code) ? t(`ai.errors.${code}`) : t('ai.errors.generic');
}
