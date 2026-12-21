import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  BookOpen,
  Sparkles,
  X,
  LayoutDashboard,
  CheckSquare,
  KanbanSquare,
  Calendar as CalendarIcon,
  Menu
} from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useStore } from '../../store/useStore';
import { cn } from '../../lib/utils';
import type { PermissionAction } from '../../types';

const MOBILE_BOTTOM_TABS: Array<{
  path: string;
  label: string;
  icon: React.ElementType;
  permission: PermissionAction;
}> = [
  { path: '/', label: 'Accueil', icon: LayoutDashboard, permission: 'modules.dashboard' },
  { path: '/tasks', label: 'Opérations', icon: CheckSquare, permission: 'modules.tasks' },
  { path: '/kanban', label: 'Kanban', icon: KanbanSquare, permission: 'modules.kanban' },
  { path: '/calendar', label: 'Calendrier', icon: CalendarIcon, permission: 'modules.calendar' }
];

export function Layout() {
  const {
    currentUser,
    hasPermission,
    isLearningMode,
    toggleLearningMode,
    setHelpDrawerOpen,
    setMobileMenuOpen
  } = useStore();

  const visibleMobileTabs = MOBILE_BOTTOM_TABS.filter((t) => hasPermission(currentUser, t.permission));

  return (
    <div className="liquid-canvas flex h-dvh w-full max-w-full overflow-hidden text-slate-50 font-sans selection:bg-emerald-500/25">
      {/* WCAG AA Skip-to-content link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-emerald-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Aller au contenu principal
      </a>

      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header />

        {isLearningMode && (
          <div
            role="status"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-blue-500/25 bg-blue-500/10 px-4 py-2 text-xs text-blue-700 backdrop-blur-md sm:px-6 dark:text-blue-200"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>
                <strong>Mode « Cliquez pour comprendre » actif</strong> — cliquez sur n’importe quelle pastille bleue{' '}
                <strong>?</strong> pour savoir comment fonctionne un élément.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHelpDrawerOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-blue-500/15 px-2.5 py-1 font-semibold hover:bg-blue-500/25"
              >
                <BookOpen className="h-3 w-3" aria-hidden="true" /> Guide complet
              </button>
              <button
                type="button"
                onClick={toggleLearningMode}
                aria-label="Désactiver le mode découverte"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-blue-500/15"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Quitter
              </button>
            </div>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-24 pt-5 focus:outline-none sm:px-6 lg:px-8 lg:py-6 custom-scrollbar"
        >
          <div className="mx-auto flex h-full w-full flex-col">
            <Outlet />
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar (<= 5 thumb-friendly destinations, >= 48px targets) */}
        <nav
          aria-label="Navigation mobile"
          className="liquid-chrome fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-[var(--surface-hairline)] px-2 lg:hidden"
        >
          {visibleMobileTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
                    isActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 hover:text-slate-100'
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Ouvrir tout le menu"
            className="flex min-h-[48px] min-w-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium text-slate-400 transition-colors hover:text-slate-100"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span>Plus</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
