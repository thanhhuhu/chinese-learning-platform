import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import type { UserSettings } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { useUpdateSettings } from './api';

function Choice<T extends string>({ value, options, onChange, name }: { value: T; options: { value: T; label: string; sample?: string; lang?: string }[]; onChange: (v: T) => void; name: string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('flex flex-col items-center gap-1 rounded-lg border p-3 text-sm transition-colors', value === o.value ? 'border-primary bg-accent text-accent-foreground' : 'hover:bg-muted')}
        >
          {o.sample && (
            <span className="text-2xl" lang={o.lang}>
              {o.sample}
            </span>
          )}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setPreferences = useUi((s) => s.setPreferences);
  const update = useUpdateSettings();
  const [script, setScript] = useState<UserSettings['script']>('simplified');
  const [phonetic, setPhonetic] = useState<UserSettings['phonetic']>('pinyin');
  const [exam, setExam] = useState<UserSettings['targetExam']>('hsk');
  const [level, setLevel] = useState<number>(1);
  const [daily, setDaily] = useState(10);

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-2xl">
        <Card className="space-y-6 p-6 md:p-8">
          <div>
            <h1 className="text-2xl font-semibold">{t('onboarding.title')}</h1>
            <p className="text-sm text-muted-foreground">{t('onboarding.subtitle')}</p>
          </div>
          <section className="space-y-2">
            <h2 className="text-sm font-medium">{t('onboarding.script')}</h2>
            <Choice
              name={t('onboarding.script')}
              value={script}
              onChange={(v) => {
                setScript(v);
                setPreferences({ script: v });
                if (v === 'traditional' && exam === 'hsk') setExam('tocfl');
              }}
              options={[
                { value: 'simplified', label: t('onboarding.simplified'), sample: '学习', lang: 'zh-Hans' },
                { value: 'traditional', label: t('onboarding.traditional'), sample: '學習', lang: 'zh-Hant' },
              ]}
            />
          </section>
          <section className="space-y-2">
            <h2 className="text-sm font-medium">{t('onboarding.phonetic')}</h2>
            <Choice
              name={t('onboarding.phonetic')}
              value={phonetic}
              onChange={setPhonetic}
              options={[
                { value: 'pinyin', label: t('onboarding.pinyin'), sample: 'xué xí' },
                { value: 'zhuyin', label: t('onboarding.zhuyin'), sample: 'ㄒㄩㄝˊ ㄒㄧˊ', lang: 'zh-Hant' },
                { value: 'both', label: t('onboarding.both') },
              ]}
            />
          </section>
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="exam">{t('onboarding.exam')}</Label>
              <NativeSelect id="exam" value={exam} onChange={(e) => setExam(e.target.value as UserSettings['targetExam'])}>
                <option value="hsk">HSK</option>
                <option value="tocfl">TOCFL</option>
                <option value="none">{t('onboarding.none')}</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="level">{t('onboarding.level')}</Label>
              <NativeSelect id="level" value={level} disabled={exam === 'none'} onChange={(e) => setLevel(Number(e.target.value))}>
                {Array.from({ length: exam === 'tocfl' ? 7 : 9 }, (_, i) => i + 1).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="daily">{t('onboarding.dailyGoal')}</Label>
              <Input id="daily" type="number" min={1} max={200} value={daily} onChange={(e) => setDaily(Number(e.target.value))} />
            </div>
          </section>
          <Button
            size="lg"
            className="w-full"
            disabled={update.isPending}
            onClick={() =>
              update.mutate(
                {
                  script,
                  phonetic,
                  targetExam: exam,
                  targetLevel: exam === 'none' ? null : level,
                  dailyNewWords: daily,
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  uiLanguage: useUi.getState().language,
                  onboarded: true,
                },
                { onSuccess: () => navigate('/', { replace: true }), onError: (e) => toast.error(e.message) },
              )
            }
          >
            {t('onboarding.start')}
          </Button>
        </Card>
      </motion.div>
    </div>
  );
}
