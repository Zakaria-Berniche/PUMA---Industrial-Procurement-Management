import React, { useEffect, useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  KanbanSquare,
  CheckSquare,
  Settings,
  LogOut,
  Calendar as CalendarIcon,
  BarChart3,
  X,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useStore } from '../../store/useStore';
import { PermissionAction } from '../../types';
import { canViewObjective } from '../../lib/scope';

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
  { icon: Settings, label: 'Réglages', path: '/settings', permission: 'modules.admin', group: 'admin' }
];

export function Sidebar() {
  const {
    currentUser,
    companyInfo,
    objectives,
    logout,
    hasPermission,
    getScope,
    mobileMenuOpen,
    setMobileMenuOpen,
    sidebarCollapsed,
    toggleSidebarCollapsed
  } = useStore();

  const userScope = getScope(currentUser);
  const urgentTaskCount = useMemo(() => {
    return (objectives || []).filter(
      (o) =>
        o.type !== 'Consultation Fournisseur' &&
        o.status !== 'Terminé' &&
        o.status !== 'Annulé' &&
        canViewObjective(o, currentUser, userScope) &&
        (o.healthStatus === 'Critique' || o.status === 'Bloqué' || o.status === 'En retard')
    ).length;
  }, [objectives, currentUser, userScope]);

  // Keyboard shortcuts: Escape closes mobile drawer, Ctrl+B / Cmd+B toggles desktop collapse
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          toggleSidebarCollapsed();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, setMobileMenuOpen, toggleSidebarCollapsed]);

  const workspaceItems = navItems.filter((item) => item.group === 'workspace' && hasPermission(currentUser, item.permission));
  const adminItems = navItems.filter((item) => item.group === 'admin' && hasPermission(currentUser, item.permission));

  const initials = (currentUser?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const renderNavLink = (item: NavItem, collapsed: boolean) => {
    const showAlertBadge = item.path === '/tasks' && urgentTaskCount > 0;
    return (
      <NavLink
        key={item.path}
        to={item.path}
        end={item.path === '/'}
        onClick={() => setMobileMenuOpen(false)}
        title={collapsed ? (showAlertBadge ? `${item.label} (${urgentTaskCount} alertes)` : item.label) : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={({ isActive }) =>
          cn(
            'relative flex min-h-[44px] items-center rounded-xl text-sm font-medium transition-all duration-150',
            collapsed ? 'justify-center px-0' : 'gap-3 px-3.5 py-2.5',
            isActive
              ? 'bg-emerald-500/14 text-emerald-700 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.24)] dark:text-emerald-300'
              : 'text-slate-400 hover:bg-[var(--surface-subtle-hover)] hover:text-slate-50'
          )
        }
      >
        {({ isActive }) => (
          <>
            {isActive && !collapsed && (
              <span
                className="absolute left-1 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
            )}
            <item.icon
              className={cn(
                'h-[18px] w-[18px] shrink-0 transition-colors',
                isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
              )}
              aria-hidden="true"
            />
            {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
            {showAlertBadge && !collapsed && (
              <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-600 tabular-nums dark:text-red-400">
                {urgentTaskCount > 99 ? '99+' : urgentTaskCount}
              </span>
            )}
            {showAlertBadge && collapsed && (
              <span
                className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-[var(--sidebar)]"
                aria-hidden="true"
              />
            )}
          </>
        )}
      </NavLink>
    );
  };

  const renderSidebarBody = (collapsed: boolean, isMobileDrawer = false) => (
    <div className="flex h-full flex-col bg-[var(--sidebar)] backdrop-blur-2xl">
      {/* Brand header + Collapse toggle */}
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-[var(--sidebar-border)]',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <NavLink
          to="/"
          onClick={() => setMobileMenuOpen(false)}
          title={collapsed ? `${companyInfo.name} — Tableau de bord` : undefined}
          className={cn('flex min-w-0 items-center rounded-xl py-1', collapsed ? 'justify-center' : 'gap-3')}
        >
          {companyInfo.logo ? (
            <img src={companyInfo.logo} alt={companyInfo.name} className="h-9 w-9 shrink-0 rounded-xl object-contain" />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-sm">
              {companyInfo.name.charAt(0).toUpperCase()}
            </div>
          )}
          {!collapsed && (
            <div className="min-w-0">
              <span className="block truncate text-base font-semibold tracking-tight text-slate-50">{companyInfo.name}</span>
              <span className="block truncate text-[11px] text-slate-400">Pilotage industriel</span>
            </div>
          )}
        </NavLink>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fermer le menu"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50 lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label="Réduire la barre latérale (Ctrl+B)"
              title="Réduire la barre latérale (Ctrl+B)"
              className="hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50 lg:flex"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        )}
      </div>

      {/* Expand button when collapsed */}
      {!isMobileDrawer && collapsed && (
        <div className="flex justify-center border-b border-[var(--sidebar-border)] py-2">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label="Déplier la barre latérale (Ctrl+B)"
            title="Déplier la barre latérale (Ctrl+B)"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav
        aria-label="Navigation principale"
        data-tour="sidebar-nav"
        className={cn(
          'flex-1 space-y-5 overflow-y-auto py-4 custom-scrollbar',
          collapsed ? 'px-2.5' : 'px-3.5'
        )}
      >
        <div className="space-y-1">
          {!collapsed && (
            <p className="px-3 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400">Espace de pilotage</p>
          )}
          {workspaceItems.map((item) => renderNavLink(item, collapsed))}
        </div>

        {adminItems.length > 0 && (
          <div className="space-y-1 border-t border-[var(--sidebar-border)] pt-4">
            {!collapsed && (
              <p className="px-3 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400">Administration</p>
            )}
            {adminItems.map((item) => renderNavLink(item, collapsed))}
          </div>
        )}
      </nav>

      {/* Account footer */}
      <div className={cn('shrink-0 space-y-2 border-t border-[var(--sidebar-border)]', collapsed ? 'p-2.5' : 'p-3.5')}>
        <NavLink
          to="/profile"
          onClick={() => setMobileMenuOpen(false)}
          title={collapsed ? `${currentUser?.name || 'Mon profil'} (${currentUser?.role || ''})` : undefined}
          className={({ isActive }) =>
            cn(
              'flex min-h-[46px] items-center rounded-xl transition-colors',
              collapsed ? 'justify-center p-1' : 'gap-3 px-2.5 py-2',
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
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-50">{currentUser?.name}</p>
              <p className="truncate text-xs text-slate-400">{currentUser?.role}</p>
            </div>
          )}
        </NavLink>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            logout();
          }}
          title={collapsed ? 'Déconnexion' : undefined}
          aria-label="Déconnexion"
          className={cn(
            'flex min-h-[42px] w-full cursor-pointer items-center rounded-xl text-sm font-medium text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500',
            collapsed ? 'justify-center px-0' : 'gap-2.5 px-3 py-2'
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && <span>Déconnexion</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Barre latérale"
        className={cn(
          'hidden h-dvh shrink-0 border-r border-[var(--sidebar-border)] transition-[width] duration-200 ease-out lg:block',
          sidebarCollapsed ? 'w-[72px]' : 'w-[244px]'
        )}
      >
        {renderSidebarBody(sidebarCollapsed, false)}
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
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
