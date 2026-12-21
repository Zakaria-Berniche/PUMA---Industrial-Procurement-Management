import React, { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  KanbanSquare,
  CheckSquare,
  Settings,
  LogOut,
  Calendar as CalendarIcon,
  BarChart3,
  X
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useStore } from '../../store/useStore';
import { PermissionAction } from '../../types';

interface NavItem {
  icon: React.ElementType;
  label: string;
  path: string;
  permission: PermissionAction;
  group: 'workspace' | 'admin';
}

const navItems: NavItem[] = [
  { icon: LayoutDashboard, label: 'Tableau de bord', path: '/', permission: 'modules.dashboard', group: 'workspace' },
  { icon: CheckSquare, label: 'Opérations', path: '/tasks', permission: 'modules.tasks', group: 'workspace' },
  { icon: KanbanSquare, label: 'Flux Kanban', path: '/kanban', permission: 'modules.kanban', group: 'workspace' },
  { icon: CalendarIcon, label: 'Calendrier', path: '/calendar', permission: 'modules.calendar', group: 'workspace' },
  { icon: BarChart3, label: 'Analyses', path: '/analysis', permission: 'modules.analysis', group: 'workspace' },
  { icon: Settings, label: 'Paramètres', path: '/settings', permission: 'modules.admin', group: 'admin' }
];

export function Sidebar() {
  const { currentUser, companyInfo, logout, hasPermission, mobileMenuOpen, setMobileMenuOpen } = useStore();

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, setMobileMenuOpen]);

  const workspaceItems = navItems.filter((item) => item.group === 'workspace' && hasPermission(currentUser, item.permission));
  const adminItems = navItems.filter((item) => item.group === 'admin' && hasPermission(currentUser, item.permission));

  const initials = (currentUser?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const renderNavLink = (item: NavItem) => (
    <NavLink
      key={item.path}
      to={item.path}
      end={item.path === '/'}
      onClick={() => setMobileMenuOpen(false)}
      className={({ isActive }) =>
        cn(
          'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150',
          isActive
            ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.22)]'
            : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
        )
      }
    >
      {({ isActive }) => (
        <>
          <item.icon
            className={cn('h-[18px] w-[18px] shrink-0 transition-colors', isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400')}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--sidebar)] backdrop-blur-2xl">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--sidebar-border)] px-5">
        <NavLink
          to="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex min-w-0 items-center gap-3 rounded-xl py-1"
        >
          {companyInfo.logo ? (
            <img src={companyInfo.logo} alt={companyInfo.name} className="h-9 w-9 shrink-0 rounded-xl object-contain" />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-sm">
              {companyInfo.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <span className="block truncate text-base font-semibold tracking-tight text-slate-50">{companyInfo.name}</span>
            <span className="block truncate text-[11px] text-slate-400">Pilotage industriel</span>
          </div>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Fermer le menu"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50 lg:hidden"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation */}
      <nav
        aria-label="Navigation principale"
        data-tour="sidebar-nav"
        className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5 custom-scrollbar"
      >
        <div className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400">Espace de pilotage</p>
          {workspaceItems.map(renderNavLink)}
        </div>

        {adminItems.length > 0 && (
          <div className="space-y-1 border-t border-[var(--sidebar-border)] pt-5">
            <p className="px-3 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400">Administration</p>
            {adminItems.map(renderNavLink)}
          </div>
        )}
      </nav>

      {/* Account footer */}
      <div className="shrink-0 space-y-2 border-t border-[var(--sidebar-border)] p-3.5">
        <NavLink
          to="/profile"
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            cn(
              'flex min-h-[48px] items-center gap-3 rounded-xl px-2.5 py-2 transition-colors',
              isActive
                ? 'bg-emerald-500/12 ring-1 ring-emerald-500/25'
                : 'hover:bg-[var(--surface-subtle)]'
            )
          }
        >
          {currentUser?.avatar ? (
            <img
              src={currentUser.avatar}
              alt={currentUser.name}
              className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[var(--surface-hairline-strong)]"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-50">{currentUser?.name}</p>
            <p className="truncate text-xs text-slate-400">{currentUser?.role}</p>
          </div>
        </NavLink>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            logout();
          }}
          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          Déconnexion
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden h-dvh w-[252px] shrink-0 border-r border-[var(--sidebar-border)] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over navigation */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/45 backdrop-blur-sm animate-in fade-in duration-200 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navigation"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="h-full w-72 max-w-[82vw] border-r border-[var(--sidebar-border)] shadow-2xl animate-in slide-in-from-left duration-250"
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
