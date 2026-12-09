import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { Sheet } from '@/components/ui/overlay';
import { Sidebar, Brand, NavList } from './Sidebar';
import { TopBar } from './TopBar';
import { GlobalSearch } from './GlobalSearch';
import { MOBILE_TABS, NAV_ITEMS } from './nav';
import { ReminderWatcher } from '@/features/planner/ReminderWatcher';

function MobileTabBar() {
  const { t } = useTranslation();
  const items = NAV_ITEMS.filter((i) => MOBILE_TABS.includes(i.key));
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Tabs">
      {items.map((item) => (
        <NavLink
          key={item.key}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'text-primary' : 'text-muted-foreground')}
        >
          <item.icon className="size-5" />
          <span className="truncate">{t(`nav.${item.key}`)}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const mobileNavOpen = useUi((s) => s.mobileNavOpen);
  const setMobileNav = useUi((s) => s.setMobileNav);

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-card focus:p-2">
        Skip to content
      </a>
      <Sidebar />
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNav} title={t('nav.menu')}>
        <Brand collapsed={false} />
        <nav className="px-2" aria-label="Main">
          <NavList collapsed={false} onNavigate={() => setMobileNav(false)} />
        </nav>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenSearch={() => setSearchOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 md:px-8 md:pb-10">
          <AnimatePresence mode="wait">
            <motion.div key={location.pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <MobileTabBar />
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <ReminderWatcher />
    </div>
  );
}
