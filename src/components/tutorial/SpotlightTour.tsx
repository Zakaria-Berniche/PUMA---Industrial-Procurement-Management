import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Compass, Lightbulb, Sparkles, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Button } from '../ui/button';
import { PAGE_TOURS, resolvePageKey } from './tutorialData';

/**
 * Interactive Apple Liquid Glass Spotlight Tour + non-intrusive first-visit prompt.
 * 100% strict-CSP compliant (zero inline style attributes): highlights the live target
 * element via the `.liquid-tour-highlight` CSS class and docks the tour card safely at
 * top or bottom of the viewport so it never clips on mobile or desktop.
 */
export function SpotlightTour() {
  const location = useLocation();
  const {
    currentUser,
    isAuthenticated,
    activeTourPage,
    activeTourStepIndex,
    seenTours,
    startTour,
    nextTourStep,
    prevTourStep,
    closeTour,
    markTourSeen
  } = useStore();

  const [dockTop, setDockTop] = useState(false);

  const currentPageKey = resolvePageKey(location.pathname);
  const activeTourConfig = activeTourPage ? PAGE_TOURS[activeTourPage] : null;
  const pageTourConfig = PAGE_TOURS[currentPageKey];

  const isAdmin = currentUser?.role === 'Admin';
  const filteredSteps = useMemo(() => {
    if (!activeTourConfig) return [];
    return activeTourConfig.steps.filter((s) => !s.adminOnly || isAdmin);
  }, [activeTourConfig, isAdmin]);

  const currentStep = filteredSteps[activeTourStepIndex];

  // Close active tour if user navigates away to another page
  useEffect(() => {
    if (activeTourPage && activeTourPage !== currentPageKey) {
      closeTour(false);
    }
  }, [currentPageKey, activeTourPage, closeTour]);

  // Apply .liquid-tour-highlight directly to target DOM node & choose non-overlapping dock edge
  useEffect(() => {
    if (!activeTourPage || !currentStep?.selector) return;

    const el = document.querySelector(currentStep.selector) as HTMLElement | null;
    if (!el) return;

    el.classList.add('liquid-tour-highlight');
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });

    const updateDock = () => {
      const rect = el.getBoundingClientRect();
      // If the highlighted element sits in the lower half of the viewport, dock the tour card at the top
      setDockTop(rect.top + rect.height / 2 > window.innerHeight * 0.56);
    };

    const timer = window.setTimeout(updateDock, 150);
    updateDock();

    window.addEventListener('resize', updateDock);
    window.addEventListener('scroll', updateDock, true);
    return () => {
      window.clearTimeout(timer);
      el.classList.remove('liquid-tour-highlight');
      window.removeEventListener('resize', updateDock);
      window.removeEventListener('scroll', updateDock, true);
    };
  }, [activeTourPage, currentStep]);

  // Keyboard navigation during active tour
  useEffect(() => {
    if (!activeTourPage || filteredSteps.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTour(true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (activeTourStepIndex >= filteredSteps.length - 1) {
          closeTour(true);
        } else {
          nextTourStep(filteredSteps.length);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevTourStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTourPage, activeTourStepIndex, filteredSteps.length, closeTour, nextTourStep, prevTourStep]);

  if (!isAuthenticated || !currentUser || currentUser.mustChangePassword) return null;

  // 1) Non-intrusive first-visit prompt for current page
  const safeSeenTours = Array.isArray(seenTours) ? seenTours : [];
  const showFirstVisitPrompt =
    !activeTourPage &&
    Boolean(pageTourConfig) &&
    !safeSeenTours.includes(currentPageKey) &&
    location.pathname !== '/login';

  if (showFirstVisitPrompt && pageTourConfig) {
    return (
      <div
        role="region"
        aria-label={`Découvrir ${pageTourConfig.pageTitle}`}
        className="fixed bottom-5 right-5 z-40 w-[340px] max-w-[calc(100vw-2rem)] animate-in fade-in slide-in-from-bottom-4 duration-300"
      >
        <div className="liquid-glass-strong rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-slate-50">Découvrir {pageTourConfig.pageTitle} ?</p>
                <button
                  type="button"
                  onClick={() => markTourSeen(currentPageKey)}
                  aria-label="Fermer la proposition de visite"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{pageTourConfig.introText}</p>
              <div className="mt-3 flex items-center gap-2">
                <Button type="button" size="sm" onClick={() => startTour(currentPageKey)}>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Visite guidée
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => markTourSeen(currentPageKey)}>
                  Passer
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2) Active Interactive Spotlight Tour
  if (!activeTourPage || !activeTourConfig || !currentStep) return null;

  const totalSteps = filteredSteps.length;
  const isFirst = activeTourStepIndex === 0;
  const isLast = activeTourStepIndex >= totalSteps - 1;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[95]"
      role="dialog"
      aria-modal="true"
      aria-label={`Visite guidée : ${currentStep.title}`}
    >
      {/* Soft backdrop scrim */}
      <div
        className="pointer-events-auto fixed inset-0 bg-black/45 backdrop-blur-[1.5px] transition-opacity dark:bg-black/60"
        onClick={() => closeTour(true)}
      />

      {/* Floating Liquid Glass Tour Card (auto-docks top or bottom without clipping) */}
      <div
        className={`liquid-glass-strong pointer-events-auto fixed left-1/2 z-[97] w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl p-5 transition-all duration-200 animate-in fade-in zoom-in-95 ${
          dockTop ? 'top-20' : 'bottom-6'
        }`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/14 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            {activeTourConfig.pageTitle} · {activeTourStepIndex + 1} / {totalSteps}
          </span>
          <button
            type="button"
            onClick={() => closeTour(true)}
            aria-label="Fermer la visite guidée"
            title="Fermer (Échap)"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mb-3.5 flex gap-1.5">
          {filteredSteps.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                idx <= activeTourStepIndex ? 'bg-emerald-500' : 'bg-[var(--surface-hairline-strong)]'
              }`}
            />
          ))}
        </div>

        <h3 className="text-base font-semibold text-slate-50">{currentStep.title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{currentStep.description}</p>

        {currentStep.tip && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-blue-500/20 bg-blue-500/[0.07] p-3 text-xs leading-relaxed text-blue-700 dark:text-blue-300">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{currentStep.tip}</span>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-[var(--surface-hairline)] pt-3.5">
          <Button type="button" variant="ghost" size="sm" onClick={() => closeTour(true)}>
            Passer
          </Button>
          <div className="flex items-center gap-2">
            {!isFirst && (
              <Button type="button" variant="outline" size="sm" onClick={prevTourStep}>
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Précédent
              </Button>
            )}
            {isLast ? (
              <Button type="button" size="sm" onClick={() => closeTour(true)}>
                <Check className="h-3.5 w-3.5" aria-hidden="true" /> Terminer
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={() => nextTourStep(totalSteps)}>
                Suivant <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
