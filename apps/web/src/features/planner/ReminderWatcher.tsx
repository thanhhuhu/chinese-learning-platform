import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useSettings } from '@/features/settings/api';
import { useGamification } from '@/features/assist/api';

const KEY = 'clp-reminded-on';
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Daily study reminder while the app is open: once a day, at or after the
 * chosen time, if nothing has been studied today. Shows a browser
 * notification when allowed, and always a toast.
 */
export function ReminderWatcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const settings = useSettings();
  const enabled = !!settings.data?.reminderEnabled;
  const summary = useGamification(enabled);
  const time = settings.data?.reminderTime ?? '20:00';

  useEffect(() => {
    if (!enabled) return;
    const check = async () => {
      const now = new Date();
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      if (localStorage.getItem(KEY) === today) return;
      if (`${pad(now.getHours())}:${pad(now.getMinutes())}` < time) return;
      const fresh = (await summary.refetch()).data;
      if (!fresh || fresh.todayXp > 0) return;
      localStorage.setItem(KEY, today);
      const body = fresh.streak.current > 0 ? t('planner.reminderBody', { streak: fresh.streak.current }) : t('planner.reminderBodyNoStreak');
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        const n = new Notification(t('planner.reminderTitle'), { body, tag: 'clp-reminder' });
        n.onclick = () => {
          window.focus();
          navigate('/flashcards/review');
        };
      }
      toast(t('planner.reminderTitle'), { description: body, duration: 15000, action: { label: t('planner.startReview'), onClick: () => navigate('/flashcards/review') } });
    };
    void check();
    const id = window.setInterval(() => void check(), 60_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, time]);

  return null;
}
