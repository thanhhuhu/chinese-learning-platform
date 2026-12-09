import type { ApiError } from '@clp/shared';
import { supabase } from './supabase';

const BASE = import.meta.env.VITE_API_URL || '/api/v1';

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

export function buildUrl(path: string, query?: Query) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return `${BASE}${path}${s ? `?${s}` : ''}`;
}

export async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiRaw(path: string, init: RequestInit & { query?: Query } = {}): Promise<Response> {
  const headers = { ...(await authHeader()), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers };
  const res = await fetch(buildUrl(path, init.query), { ...init, headers });
  if (!res.ok) {
    let body: ApiError | undefined;
    try {
      body = (await res.json()) as ApiError;
    } catch {
      /* not JSON */
    }
    throw new ApiRequestError(res.status, body?.error.code ?? 'http_error', body?.error.message ?? res.statusText, body?.error.details);
  }
  return res;
}

export async function api<T>(path: string, init: Omit<RequestInit, 'body'> & { query?: Query; json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await apiRaw(path, { ...rest, body: json === undefined ? undefined : JSON.stringify(json) });
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Triggers a browser download of an authenticated API response. */
export async function downloadFromApi(path: string, query?: Query) {
  const res = await apiRaw(path, { query });
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
