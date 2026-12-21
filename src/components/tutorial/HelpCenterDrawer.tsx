import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookOpen, ChevronDown, ChevronRight, Compass, Keyboard, Search, Sparkles } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Drawer } from '../ui/Drawer';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { HELP_GUIDES, KEYBOARD_SHORTCUTS, PAGE_TOURS, resolvePageKey } from './tutorialData';

/**
 * Interactive Help Center Drawer ("Comment ça marche ?") with priority z-[125].
 * Displays contextual guides for the active page first, live search, step-by-step cards,
 * keyboard shortcuts, and quick launch buttons for Spotlight Tour & Mode Découverte.
 */
export function HelpCenterDrawer() {
  const location = useLocation();
  const {
    currentUser,
    helpDrawerOpen,
    setHelpDrawerOpen,
    isLearningMode,
    toggleLearningMode,
    startTour
  } = useStore();

  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>('guide-navigation');

  const pageKey = resolvePageKey(location.pathname);
  const currentTour = PAGE_TOURS[pageKey];
  const isAdmin = currentUser?.role === 'Admin';

  const visibleGuides = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HELP_GUIDES.filter((g) => {
      if (g.adminOnly && !isAdmin) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q) ||
        g.steps.some((s) => s.toLowerCase().includes(q)) ||
        g.keywords.some((k) => k.toLowerCase().includes(q))
      );
    }).sort((a, b) => {
      const aForPage = a.pageKeys.includes(pageKey) ? 0 : 1;
      const bForPage = b.pageKeys.includes(pageKey) ? 0 : 1;
      return aForPage - bForPage;
    });
  }, [query, isAdmin, pageKey]);

  return (
    <Drawer
      isOpen={helpDrawerOpen}
      onClose={() => setHelpDrawerOpen(false)}
      size="lg"
      zIndexClass="z-[125]"
      headerLeft={
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/14 text-blue-700">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Comment ça marche ?"
      subtitle="Guides interactifs, visite guidée et mode découverte PUMA"
      bodyClassName="p-6 space-y-6"
    >
      {/* Active Page Quick Actions */}
      <div className="liquid-surface space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Page active</p>
            <p className="text-sm font-semibold text-slate-50">{currentTour?.pageTitle || 'PUMA'}</p>
          </div>
          {currentTour && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setHelpDrawerOpen(false);
                startTour(pageKey);
              }}
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Lancer la visite guidée
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] pt-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-100">Mode « Cliquez pour comprendre »</p>
            <p className="text-[11px] text-slate-400">
              Affiche en surbrillance bleue toutes les pastilles ? cliquables sur vos écrans.
            </p>
          </div>
          <Button
            type="button"
            variant={isLearningMode ? 'default' : 'outline'}
            size="sm"
            onClick={toggleLearningMode}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {isLearningMode ? 'Désactiver' : 'Activer'}
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un sujet : Kanban, SLA, bloqué, PDF, LDAP…"
          aria-label="Rechercher dans l'aide"
          className="liquid-input min-h-[42px] w-full rounded-xl pl-10 pr-4 text-sm placeholder:text-slate-400"
        />
      </div>

      {/* Step-by-Step Guides */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Fiches pratiques ({visibleGuides.length})
        </h3>

        {visibleGuides.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-10 text-center text-sm text-slate-400">
            Aucun guide ne correspond à « {query} ».
          </div>
        ) : (
          visibleGuides.map((guide) => {
            const isExpanded = expandedId === guide.id;
            const isContextual = guide.pageKeys.includes(pageKey);
            return (
              <div
                key={guide.id}
                className={`overflow-hidden rounded-2xl border transition-colors ${
                  isExpanded
                    ? 'liquid-glass border-emerald-500/30'
                    : 'liquid-surface hover:border-[var(--surface-hairline-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : guide.id)}
                  aria-expanded={isExpanded}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-50">{guide.title}</span>
                      {isContextual && <Badge variant="success">Cette page</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">{guide.summary}</p>
                  </div>
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}
                </button>

                {isExpanded && (
                  <ol className="space-y-2.5 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-4 py-3.5">
                    {guide.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-200">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11px] font-bold text-emerald-700 tabular-nums">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Keyboard Shortcuts */}
      <div className="liquid-surface space-y-3 rounded-2xl p-4">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Keyboard className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Raccourcis clavier
        </h3>
        <div className="divide-y divide-[var(--surface-hairline)]">
          {KEYBOARD_SHORTCUTS.map((sc) => (
            <div key={sc.keys} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="text-xs text-slate-300">{sc.label}</span>
              <kbd className="shrink-0 rounded-md border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass-strong)] px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-100">
                {sc.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </Drawer>
  );
}
