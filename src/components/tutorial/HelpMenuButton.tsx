import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { BookOpen, Compass, HelpCircle, RotateCcw, Sparkles } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { PAGE_TOURS, resolvePageKey } from './tutorialData';

/**
 * Consistent Prominent Help button in Topbar (Task 3 + WCAG 2.2 Consistent Help).
 * Always visible at top-right with highest layer priority (z-[120]) for:
 *  1) Interactive Spotlight Tour for the active page
 *  2) Mode Découverte ("Cliquez pour comprendre" — highlights clickable InfoTooltips)
 *  3) Help Center XL Modal ("Comment ça marche ?", z-[125])
 */
export function HelpMenuButton({ hideSpacer = false }: { hideSpacer?: boolean } = {}) {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const {
    isLearningMode,
    toggleLearningMode,
    startTour,
    setHelpModalOpen,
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
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        return;
      }
      if (!isInput && e.key === '?' && e.shiftKey) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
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

  const floatingHelp = (
    <div className="fixed right-4 top-3 z-[115] sm:right-6" ref={menuRef}>
      <button
        type="button"
        data-tour="header-help"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Aide et didacticiels interactifs"
        title="Aide & didacticiels (Shift + ?)"
        className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold shadow-sm transition-all ${
          isOpen || isLearningMode
            ? 'bg-blue-700 text-white ring-2 ring-blue-500/35'
            : 'bg-blue-600 text-white hover:bg-blue-700'
        }`}
      >
        <HelpCircle className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
        <span>Aide</span>
        {isLearningMode && (
          <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Menu d'aide et didacticiels"
          className="liquid-glass-strong absolute right-0 z-[118] mt-2 w-80 overflow-hidden rounded-2xl p-2 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-150"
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
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/14 text-emerald-600">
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
                    : 'bg-blue-500/14 text-blue-600'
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
                        ? 'bg-blue-500/18 text-blue-600'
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
                setHelpModalOpen(true);
              }}
              className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/14 text-violet-600">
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

  return (
    <>
      {/* Exact spacer preserving Header right-side alignment while the live Help trigger stays portaled above all modals */}
      {!hideSpacer && <div className="h-10 w-[84px] shrink-0" aria-hidden="true" />}
      {typeof document !== 'undefined' ? createPortal(floatingHelp, document.body) : floatingHelp}
    </>
  );
}
