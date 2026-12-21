import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookOpen, Compass, HelpCircle, RotateCcw, Sparkles } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { PAGE_TOURS, resolvePageKey } from './tutorialData';

/**
 * Consistent Help button in Header (WCAG 2.2 Consistent Help).
 * Gives one-click access to:
 *  1) Interactive Spotlight Tour for the active page
 *  2) Mode Découverte ("Cliquez pour comprendre" — highlights clickable InfoTooltips)
 *  3) Help Center Drawer ("Comment ça marche ?")
 */
export function HelpMenuButton() {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const {
    isLearningMode,
    toggleLearningMode,
    startTour,
    setHelpDrawerOpen,
    resetAllTours
  } = useStore();

  const pageKey = resolvePageKey(location.pathname);
  const currentTour = PAGE_TOURS[pageKey];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        return;
      }
      if (!isInput && e.key === '?' && e.shiftKey) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isOpen]);

  return (
    <div className="relative" ref={menuRef} data-tour="header-help">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Aide et didacticiels interactifs"
        title="Aide & didacticiels (Shift + ?)"
        className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors ${
          isOpen || isLearningMode
            ? 'bg-blue-500/15 text-blue-600 ring-1 ring-blue-500/30 dark:text-blue-300'
            : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
        }`}
      >
        <HelpCircle className="h-[18px] w-[18px]" aria-hidden="true" />
        <span className="hidden md:inline">Aide</span>
        {isLearningMode && (
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Menu d'aide et didacticiels"
          className="liquid-glass-strong absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl p-2 animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[var(--surface-hairline)] px-3 py-2">
            <div>
              <p className="text-xs font-semibold text-slate-50">Aide & Didactique</p>
              <p className="text-[11px] text-slate-400">Page active : {currentTour?.pageTitle || 'PUMA'}</p>
            </div>
            <kbd className="rounded-md border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              Shift ?
            </kbd>
          </div>

          <div className="space-y-1">
            {currentTour && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  startTour(pageKey);
                }}
                className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/14 text-emerald-600 dark:text-emerald-400">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-50">Visite guidée de cette page</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                    Parcours pas-à-pas sur « {currentTour.pageTitle} »
                  </p>
                </div>
              </button>
            )}

            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={isLearningMode}
              onClick={() => {
                toggleLearningMode();
                setIsOpen(false);
              }}
              className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
            >
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  isLearningMode
                    ? 'bg-blue-600 text-white'
                    : 'bg-blue-500/14 text-blue-600 dark:text-blue-400'
                }`}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-50">Mode « Cliquez pour comprendre »</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isLearningMode
                        ? 'bg-blue-500/18 text-blue-600 dark:text-blue-300'
                        : 'bg-[var(--surface-subtle)] text-slate-400'
                    }`}
                  >
                    {isLearningMode ? 'Actif' : 'Off'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                  Met en avant les pastilles ? cliquables sur l’écran
                </p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                setHelpDrawerOpen(true);
              }}
              className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/14 text-violet-600 dark:text-violet-400">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-50">Centre « Comment ça marche ? »</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                  Fiches rapides, recherche et raccourcis clavier
                </p>
              </div>
            </button>
          </div>

          <div className="mt-1.5 border-t border-[var(--surface-hairline)] pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                resetAllTours();
                setIsOpen(false);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-medium text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Réafficher les propositions de 1re visite
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
