import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, MonitorSmartphone, RefreshCw, RotateCw, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlay';
import { cn } from '@/lib/utils';
import { downloadPack, syncNow, useOffline } from './sync';
import { installApp, reloadForUpdate, usePwa } from './pwa';

function formatTime(iso: string | null, lang: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' });
}

/** Top bar status: shows only when offline or when answers wait to be sent. */
export function OfflineIndicator() {
  const { t, i18n } = useTranslation();
  const { online, pending, syncing, lastSyncAt } = useOffline();
  if (online && pending === 0 && !syncing) return null;
  const label = !online
    ? [t('offline.offline'), pending ? t('offline.pendingShort', { count: pending }) : ''].filter(Boolean).join(' · ')
    : syncing
      ? t('offline.syncing')
      : t('offline.pendingShort', { count: pending });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium',
            online ? 'border-primary/40 bg-primary/10 text-primary' : 'border-warning/40 bg-warning/10 text-warning',
          )}
        >
          {online ? <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} /> : <WifiOff className="size-3.5" />}
          <span className="hidden sm:inline">{label}</span>
          {pending > 0 && <span className="tabular-nums sm:hidden">{pending}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          {online ? <Wifi className="size-4 text-success" /> : <WifiOff className="size-4 text-warning" />}
          {online ? t('offline.online') : t('offline.offline')}
        </p>
        <p className="text-sm text-muted-foreground">
          {!online ? t('offline.offlineBody') : pending ? t('offline.pendingBody', { count: pending }) : t('offline.allSent')}
        </p>
        <p className="text-xs text-muted-foreground">{t('offline.lastSync', { time: formatTime(lastSyncAt, i18n.language) })}</p>
        <Button size="sm" className="w-full" disabled={!online || syncing || pending === 0} onClick={() => void syncNow()}>
          <RefreshCw className={cn(syncing && 'animate-spin')} />
          {t('offline.syncNow')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** Settings card: what is saved on the device, sync status, install button. */
export function OfflineSettingsCard() {
  const { t, i18n } = useTranslation();
  const { online, pending, syncing, lastSyncAt, packSavedAt, packCards, lastError } = useOffline();
  const { canInstall, installed } = usePwa();
  const [downloading, setDownloading] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('offline.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('offline.intro')}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">{t('offline.savedCards')}</dt>
            <dd className="text-lg font-semibold tabular-nums">{packCards}</dd>
            <dd className="text-xs text-muted-foreground">{t('offline.savedAt', { time: formatTime(packSavedAt, i18n.language) })}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">{t('offline.waiting')}</dt>
            <dd className="text-lg font-semibold tabular-nums">{pending}</dd>
            <dd className="text-xs text-muted-foreground">{t('offline.lastSync', { time: formatTime(lastSyncAt, i18n.language) })}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">{t('offline.connection')}</dt>
            <dd className={cn('text-lg font-semibold', online ? 'text-success' : 'text-warning')}>{online ? t('offline.online') : t('offline.offline')}</dd>
            {lastError && lastError !== 'offline' && <dd className="text-xs text-destructive">{t('offline.syncFailed')}</dd>}
          </div>
        </dl>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            variant="outline"
            disabled={!online || downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                await downloadPack({ force: true });
                toast.success(t('offline.downloaded', { count: useOffline.getState().packCards }));
              } catch (e) {
                toast.error(e instanceof Error ? e.message : t('common.errorBody'));
              } finally {
                setDownloading(false);
              }
            }}
          >
            <Download />
            {t('offline.download')}
          </Button>
          <Button variant="outline" disabled={!online || syncing || pending === 0} onClick={() => void syncNow()}>
            <RefreshCw className={cn(syncing && 'animate-spin')} />
            {t('offline.syncNow')}
          </Button>
          {installed ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground sm:ml-auto">
              <MonitorSmartphone className="size-4" />
              {t('offline.installed')}
            </p>
          ) : canInstall ? (
            <Button className="sm:ml-auto" onClick={() => void installApp()}>
              <MonitorSmartphone />
              {t('offline.install')}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground sm:ml-auto sm:max-w-xs">{t('offline.installHint')}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Bottom banner when a new version has been downloaded. */
export function UpdateBanner() {
  const { t } = useTranslation();
  const updateReady = usePwa((s) => s.updateReady);
  if (!updateReady) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-md items-center gap-3 rounded-lg border bg-card p-3 shadow-lg md:bottom-4">
      <p className="flex-1 text-sm">{t('offline.updateReady')}</p>
      <Button size="sm" onClick={reloadForUpdate}>
        <RotateCw />
        {t('offline.reload')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => usePwa.setState({ updateReady: false })}>
        {t('offline.later')}
      </Button>
    </div>
  );
}
