import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bell, LogOut, Menu, Monitor, Moon, Search, Settings, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/overlay';
import { useUi, type Theme } from '@/stores/ui';
import { supabase } from '@/lib/supabase';
import { useProfile, useUpdateSettings } from '@/features/settings/api';
import { LanguageSwitcher } from './LanguageSwitcher';
import { OfflineIndicator } from '@/features/offline/OfflineUi';

function ThemeToggle() {
  const { t } = useTranslation();
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const update = useUpdateSettings();
  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('topbar.theme')}>
          <Icon className="size-[18px]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t('topbar.theme')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(v) => {
            setTheme(v as Theme);
            update.mutate({ theme: v as Theme });
          }}
        >
          <DropdownMenuRadioItem value="light">{t('topbar.light')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">{t('topbar.dark')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">{t('topbar.system')}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NotificationCenter() {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('topbar.notifications')}>
          <Bell className="size-[18px]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <p className="mb-2 text-sm font-medium">{t('topbar.notifications')}</p>
        <p className="text-sm text-muted-foreground">{t('topbar.noNotifications')}</p>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const profile = useProfile();
  const name = profile.data?.displayName || profile.data?.email || '';
  const initials = (name || '?').slice(0, 1).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex size-9 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground" aria-label={t('topbar.profile')}>
          {initials}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/settings')}>
          <Settings />
          {t('nav.settings')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            void supabase.auth.signOut().then(() => navigate('/login'));
          }}
        >
          <LogOut />
          {t('topbar.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TopBar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { t } = useTranslation();
  const setMobileNav = useUi((s) => s.setMobileNav);
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur md:px-6">
      <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileNav(true)} aria-label={t('nav.menu')}>
        <Menu className="size-5" />
      </Button>
      <button
        type="button"
        onClick={onOpenSearch}
        className="flex h-9 flex-1 items-center gap-2 rounded-md border bg-card px-3 text-left text-sm text-muted-foreground hover:bg-muted md:max-w-md"
      >
        <Search className="size-4 shrink-0" />
        <span className="truncate">{t('topbar.searchPlaceholder')}</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[11px] font-medium sm:inline">Ctrl K</kbd>
      </button>
      <div className="ml-auto flex items-center gap-1">
        <OfflineIndicator />
        <NotificationCenter />
        <div className="hidden items-center gap-1 sm:flex">
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
        <UserMenu />
      </div>
    </header>
  );
}
