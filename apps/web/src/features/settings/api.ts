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
    if (q.data) {
      setPreferences({
        script: q.data.script,
        phonetic: q.data.phonetic,
        toneColors: q.data.toneColors,
        theme: q.data.theme,
        language: q.data.uiLanguage,
      });
    }
  }, [q.data, setPreferences]);
  return q;
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<UserSettings> & { onboarded?: boolean }) => api<Settings>('/me/settings', { method: 'PATCH', json: patch }),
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
