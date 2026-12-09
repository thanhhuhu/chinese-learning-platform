import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../env';

export type Db = SupabaseClient;

export interface SupabaseFactory {
  /** Client that acts as the signed-in user: every query is subject to RLS. */
  forUser(accessToken: string): Db;
  /** Client with only the anon key, for public reference data. */
  anon(): Db;
  /** Resolves the user id from an access token, or null when invalid. */
  verify(accessToken: string): Promise<{ id: string; email?: string } | null>;
  /** Deletes an auth user (cascades to all their data). Needs the service role key. */
  deleteUser(userId: string): Promise<void>;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export function createSupabaseFactory(env: Env): SupabaseFactory {
  const anonClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, noSession);
  return {
    forUser(accessToken) {
      return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        ...noSession,
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
      });
    },
    anon: () => anonClient,
    async verify(accessToken) {
      // getClaims checks the token's signature locally (keys fetched once and cached), so most requests
      // skip a round trip to Supabase Auth. Projects still on the old shared secret fall back to a server check.
      const { data, error } = await anonClient.auth.getClaims(accessToken);
      if (error || !data?.claims.sub) return null;
      return { id: data.claims.sub, email: typeof data.claims.email === 'string' ? data.claims.email : undefined };
    },
    async deleteUser(userId) {
      if (!env.SUPABASE_SERVICE_ROLE_KEY) {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
      }
      const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, noSession);
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
  };
}
