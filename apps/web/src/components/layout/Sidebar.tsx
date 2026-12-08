import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';
import { Tooltip } from '@/components/ui/misc';
import { NAV_ITEMS, SHIPPED_PHASE } from './nav';

export function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV_ITEMS.map((item) => {
        const link = (
          <NavLink
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex h-9 items-center gap-3 rounded-md px-2.5 text-sm font-medium transition-colors',
                isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                collapsed && 'justify-center px-0',
              )
            }
            aria-label={collapsed ? t(`nav.${item.key}`) : undefined}
          >
            <item.icon className="size-[18px] shrink-0" />
            {!collapsed && <span className="flex-1 truncate">{t(`nav.${item.key}`)}</span>}
            {!collapsed && item.phase > SHIPPED_PHASE && <span className="size-1.5 rounded-full bg-border" aria-hidden />}
          </NavLink>
        );
        return <li key={item.key}>{collapsed ? <Tooltip content={t(`nav.${item.key}`)}>{link}</Tooltip> : link}</li>;
      })}
    </ul>
  );
}

export function Brand({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex h-14 items-center gap-2 px-3', collapsed && 'justify-center px-0')}>
      <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-lg text-primary-foreground" lang="zh-Hans">
        学
      </div>
      {!collapsed && <span className="font-semibold">{t('appName')}</span>}
    </div>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const toggle = useUi((s) => s.toggleSidebar);
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-card transition-[width] duration-200 md:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <Brand collapsed={collapsed} />
      <nav className="flex-1 overflow-y-auto px-2 py-2" aria-label="Main">
        <NavList collapsed={collapsed} />
      </nav>
      <div className="border-t p-2">
        <button
          type="button"
          onClick={toggle}
          className={cn('flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm text-muted-foreground hover:bg-muted', collapsed && 'justify-center px-0')}
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
        >
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          {!collapsed && t('nav.collapse')}
        </button>
      </div>
    </aside>
  );
}
