import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserSettings } from '@clp/shared';
import { api } from '@/lib/api';
import { useUi } from '@/stores/ui';
import { useAuth } from '@/features/auth/AuthProvider';

export type Settings = UserSettings & { onboarded: boolean };
export interface Profile {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarPath: string | null;
}

/**
 * When the settings data last copied into the UI store. Shared by every
 * useSettings() caller, so a page that mounts later (e.g. the dashboard) does
 * not re-apply an older server copy over a theme the user just picked.
 */
let appliedAt = 0;

/** Loads settings and mirrors display preferences into the UI store. */
export function useSettings() {
  const { session } = useAuth();
  const setPreferences = useUi((s) => s.setPreferences);
  const q = useQuery({
    queryKey: ['settings'],
    queryFn: () => api<Settings>('/me/settings'),
    enabled: !!session,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (!q.data || q.dataUpdatedAt <= appliedAt) return;
    appliedAt = q.dataUpdatedAt;
    setPreferences({
      script: q.data.script,
      phonetic: q.data.phonetic,
      toneColors: q.data.toneColors,
      theme: q.data.theme,
      language: q.data.uiLanguage,
    });
  }, [q.data, q.dataUpdatedAt, setPreferences]);
  return q;
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<UserSettings> & { onboarded?: boolean }) => api<Settings>('/me/settings', { method: 'PATCH', json: patch }),
    // Update the cache right away so a refetch or a page mounting mid-request
    // sees the new values, not the ones from before the change.
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ['settings'] });
      qc.setQueryData<Settings>(['settings'], (old) => (old ? { ...old, ...patch, onboarded: patch.onboarded ?? old.onboarded } : old));
    },
    onSuccess: (data) => qc.setQueryData(['settings'], data),
  });
}

export function useProfile() {
  const { session } = useAuth();
  return useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/me/profile'), enabled: !!session, staleTime: 5 * 60_000 });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string | null) => api('/me/profile', { method: 'PATCH', json: { displayName } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile'] }),
  });
}
