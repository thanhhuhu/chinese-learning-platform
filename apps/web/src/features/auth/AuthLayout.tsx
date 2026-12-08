import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Card } from '@/components/ui/card';
import { supabaseConfigured } from '@/lib/supabase';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';

export function AuthLayout({ title, children }: { title: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-10">
      <div className="absolute right-4 top-4">
        <LanguageSwitcher />
      </div>
      <div className="flex flex-col items-center gap-2 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-2xl text-primary-foreground" lang="zh-Hans">
          学
        </div>
        <p className="max-w-xs text-sm text-muted-foreground">{t('auth.tagline')}</p>
      </div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        <Card className="p-6">
          <h1 className="mb-4 text-xl font-semibold">{title}</h1>
          {!supabaseConfigured && (
            <p role="alert" className="mb-4 rounded-md bg-warning/15 p-3 text-sm text-warning">
              {t('auth.notConfigured')}
            </p>
          )}
          {children}
        </Card>
      </motion.div>
    </div>
  );
}
