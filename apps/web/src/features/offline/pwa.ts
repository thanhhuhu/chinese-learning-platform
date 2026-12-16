/**
 * Installable app (PWA): service worker registration, update prompt and the
 * browser's "install" prompt.
 */
import { create } from 'zustand';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** The browser offered to install the app; call install() to show its dialog. */
  canInstall: boolean;
  installed: boolean;
  /** A new version is downloaded and waits for a reload. */
  updateReady: boolean;
  /** The app shell is cached, so it opens without a connection. */
  offlineReady: boolean;
}

export const usePwa = create<PwaState>(() => ({
  canInstall: false,
  installed: typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches,
  updateReady: false,
  offlineReady: false,
}));

let deferred: BeforeInstallPromptEvent | null = null;
let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null;

export async function installApp() {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  usePwa.setState({ canInstall: false, installed: outcome === 'accepted' });
  return outcome === 'accepted';
}

export function reloadForUpdate() {
  void applyUpdate?.(true);
}

export function startPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    usePwa.setState({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => usePwa.setState({ installed: true, canInstall: false }));

  // The service worker only exists in production builds
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    applyUpdate = registerSW({
      onNeedRefresh: () => usePwa.setState({ updateReady: true }),
      onOfflineReady: () => usePwa.setState({ offlineReady: true }),
      onRegisteredSW(_url, reg) {
        // Look for a new version every hour while the app stays open
        if (reg) window.setInterval(() => void reg.update(), 60 * 60_000);
      },
    });
  });
}
