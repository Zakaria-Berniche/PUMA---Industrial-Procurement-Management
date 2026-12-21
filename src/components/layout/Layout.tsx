import React from 'react';
import { Outlet } from 'react-router-dom';
import { BookOpen, Sparkles, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useStore } from '../../store/useStore';

export function Layout() {
  const { isLearningMode, toggleLearningMode, setHelpDrawerOpen } = useStore();

  return (
    <div className="liquid-canvas flex h-dvh w-full max-w-full overflow-hidden text-slate-50 font-sans selection:bg-emerald-500/25">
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

        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 lg:px-8 lg:py-6 custom-scrollbar">
          <div className="mx-auto flex h-full w-full max-w-[1440px] flex-col">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
