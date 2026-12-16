import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Download, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { UserSettings } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { Skeleton, Switch } from '@/components/ui/misc';
import { ErrorState, PageHeader } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { api, downloadFromApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { LANGUAGES } from '@/lib/i18n';
import { useProfile, useSettings, useUpdateProfile, useUpdateSettings } from './api';
import { OfflineSettingsCard } from '@/features/offline/OfflineUi';

function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-0.5">
        <Label htmlFor={htmlFor}>{label}</Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="sm:w-64">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const profile = useProfile();
  const update = useUpdateSettings();
  const updateProfile = useUpdateProfile();
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletePending, setDeletePending] = useState(false);

  useEffect(() => setName(profile.data?.displayName ?? ''), [profile.data?.displayName]);

  if (settings.isError) return <ErrorState onRetry={() => void settings.refetch()} />;
  if (!settings.data) return <Skeleton className="h-96" />;
  const s = settings.data;
  const set = (patch: Partial<UserSettings>) => update.mutate(patch, { onError: (e) => toast.error(e.message) });

  return (
    <div className="space-y-6">
      <PageHeader title={t('settings.title')} />

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.profile')}</CardTitle>
        </CardHeader>
        <CardContent className="divide-y">
          <Row label={t('auth.email')}>
            <p className="text-sm text-muted-foreground">{profile.data?.email}</p>
          </Row>
          <Row label={t('auth.displayName')} htmlFor="dn">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                updateProfile.mutate(name.trim() || null, { onSuccess: () => toast.success(t('common.saved')) });
              }}
            >
              <Input id="dn" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
              <Button type="submit" variant="outline">
                {t('common.save')}
              </Button>
            </form>
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.learning')}</CardTitle>
        </CardHeader>
        <CardContent className="divide-y">
          <Row label={t('onboarding.script')} htmlFor="script">
            <NativeSelect id="script" value={s.script} onChange={(e) => set({ script: e.target.value as UserSettings['script'] })}>
              <option value="simplified">{t('onboarding.simplified')}</option>
              <option value="traditional">{t('onboarding.traditional')}</option>
            </NativeSelect>
          </Row>
          <Row label={t('onboarding.phonetic')} htmlFor="phonetic">
            <NativeSelect id="phonetic" value={s.phonetic} onChange={(e) => set({ phonetic: e.target.value as UserSettings['phonetic'] })}>
              <option value="pinyin">{t('onboarding.pinyin')}</option>
              <option value="zhuyin">{t('onboarding.zhuyin')}</option>
              <option value="both">{t('onboarding.both')}</option>
            </NativeSelect>
          </Row>
          <Row label={t('settings.toneColors')} hint={t('settings.toneColorsHint')} htmlFor="tones">
            <Switch id="tones" checked={s.toneColors} onCheckedChange={(v) => set({ toneColors: v })} />
          </Row>
          <Row label={t('onboarding.exam')} htmlFor="exam">
            <div className="flex gap-2">
              <NativeSelect id="exam" value={s.targetExam} onChange={(e) => set({ targetExam: e.target.value as UserSettings['targetExam'] })}>
                <option value="none">{t('onboarding.none')}</option>
                <option value="hsk">HSK</option>
                <option value="tocfl">TOCFL</option>
              </NativeSelect>
              <NativeSelect aria-label={t('onboarding.level')} value={s.targetLevel ?? ''} disabled={s.targetExam === 'none'} onChange={(e) => set({ targetLevel: e.target.value ? Number(e.target.value) : null })}>
                <option value="">—</option>
                {Array.from({ length: s.targetExam === 'tocfl' ? 7 : 9 }, (_, i) => i + 1).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </Row>
          <Row label={t('onboarding.dailyGoal')} htmlFor="daily">
            <Input id="daily" type="number" min={0} max={200} defaultValue={s.dailyNewWords} onBlur={(e) => set({ dailyNewWords: Number(e.target.value) })} />
          </Row>
          <Row label={t('settings.dailyReviews')} htmlFor="reviews">
            <Input id="reviews" type="number" min={0} max={1000} defaultValue={s.dailyReviewCards} onBlur={(e) => set({ dailyReviewCards: Number(e.target.value) })} />
          </Row>
          <Row label={t('settingsAssist.gamification')} hint={t('settingsAssist.gamificationHint')} htmlFor="gami">
            <Switch id="gami" checked={s.gamificationEnabled} onCheckedChange={(v) => set({ gamificationEnabled: v })} />
          </Row>
          <Row label={t('settingsAssist.dailyXpGoal')} hint={t('settingsAssist.dailyXpGoalHint')} htmlFor="xpgoal">
            <Input id="xpgoal" type="number" min={10} max={500} defaultValue={s.dailyXpGoal} onBlur={(e) => set({ dailyXpGoal: Math.min(500, Math.max(10, Number(e.target.value) || 30)) })} />
          </Row>
          <Row label={t('settings.desiredRetention')} hint={t('settings.desiredRetentionHint')} htmlFor="retention">
            <NativeSelect id="retention" value={String(Math.round((s.desiredRetention ?? 0.9) * 100))} onChange={(e) => set({ desiredRetention: Number(e.target.value) / 100 })}>
              {[80, 85, 90, 93, 95, 97].map((v) => (
                <option key={v} value={v}>
                  {v}%
                </option>
              ))}
            </NativeSelect>
          </Row>
          <Row label={t('settings.timezone')} htmlFor="tz">
            <Input id="tz" defaultValue={s.timezone} onBlur={(e) => e.target.value && set({ timezone: e.target.value })} />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.appearance')}</CardTitle>
        </CardHeader>
        <CardContent className="divide-y">
          <Row label={t('topbar.theme')} htmlFor="theme">
            <NativeSelect id="theme" value={s.theme} onChange={(e) => set({ theme: e.target.value as UserSettings['theme'] })}>
              <option value="light">{t('topbar.light')}</option>
              <option value="dark">{t('topbar.dark')}</option>
              <option value="system">{t('topbar.system')}</option>
            </NativeSelect>
          </Row>
          <Row label={t('topbar.language')} htmlFor="lang">
            <NativeSelect id="lang" value={s.uiLanguage} onChange={(e) => set({ uiLanguage: e.target.value as UserSettings['uiLanguage'] })}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </NativeSelect>
          </Row>
        </CardContent>
      </Card>

      <OfflineSettingsCard />

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.data')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button variant="outline" onClick={() => void downloadFromApi('/me/export').catch((e: Error) => toast.error(e.message))}>
            <Download />
            {t('settings.exportData')}
          </Button>
          <Button variant="outline" onClick={() => void downloadFromApi('/vocabulary/export', { format: 'csv' }).catch((e: Error) => toast.error(e.message))}>
            <Download />
            {t('settings.exportVocab')}
          </Button>
          <Button variant="link" asChild>
            <Link to="/about/data-sources">{t('settings.dataSources')}</Link>
          </Button>
          <Button variant="destructive" className="sm:ml-auto" onClick={() => setDeleting(true)}>
            <Trash2 />
            {t('settings.deleteAccount')}
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('settings.deleteAccount')}
        description={t('settings.deleteAccountBody')}
        confirmLabel={t('settings.deleteAccountConfirm')}
        typeToConfirm="DELETE"
        pending={deletePending}
        onConfirm={async () => {
          setDeletePending(true);
          try {
            await api('/me', { method: 'DELETE', json: { confirm: 'DELETE' } });
            await supabase.auth.signOut();
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setDeletePending(false);
          }
        }}
      />
    </div>
  );
}
