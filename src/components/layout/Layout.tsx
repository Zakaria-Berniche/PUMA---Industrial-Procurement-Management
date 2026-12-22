import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useStore } from '../../store/useStore';
import { cn } from '../../lib/utils';

export function Layout() {
  const location = useLocation();
  const { isLearningMode, toggleLearningMode } = useStore();

  const isCockpitRoute =
    location.pathname === '/' ||
    location.pathname === '' ||
    location.pathname.startsWith('/tasks') ||
    location.pathname.startsWith('/kanban') ||
    location.pathname.startsWith('/calendar') ||
    location.pathname.startsWith('/analysis') ||
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/workflow-settings');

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
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-blue-500/25 bg-blue-500/10 px-6 py-2 text-xs text-blue-700 backdrop-blur-md"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>
                <strong>Mode « Cliquez pour comprendre » actif</strong> — cliquez sur n’importe quelle pastille bleue{' '}
                <strong>?</strong> pour savoir comment fonctionne un élément.
              </span>
            </div>
            <button
              type="button"
              onClick={toggleLearningMode}
              aria-label="Désactiver le mode découverte"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-blue-500/15"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Quitter
            </button>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            'min-w-0 flex-1 overflow-x-hidden focus:outline-none custom-scrollbar',
            isCockpitRoute
              ? 'overflow-y-auto px-3.5 py-2.5 lg:overflow-hidden'
              : 'overflow-y-auto px-6 py-6 lg:px-8'
          )}
        >
          <div className="mx-auto flex h-full min-h-0 w-full flex-col">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
