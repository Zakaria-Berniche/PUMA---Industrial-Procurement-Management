import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookOpen, Compass, Keyboard, Search, Sparkles } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import { Button } from '../ui/button';
import { HELP_GUIDES, KEYBOARD_SHORTCUTS, PAGE_TOURS, resolvePageKey } from './tutorialData';

/**
 * Interactive Help Center XL Modal ("Comment ça marche ?") with priority z-[125].
 * Uses State-Driven SmartDrawers: contextual guides for the active page stand out as Active,
 * while secondary guides and shortcuts stay compact (dormant 38px) until unfolded.
 */
export function HelpCenterModal() {
  const location = useLocation();
  const {
    currentUser,
    hasPermission,
    helpModalOpen,
    setHelpModalOpen,
    isLearningMode,
    toggleLearningMode,
    startTour
  } = useStore();

  const [query, setQuery] = useState('');

  const pageKey = resolvePageKey(location.pathname);
  const currentTour = PAGE_TOURS[pageKey];
  const isAdmin = currentUser?.role === 'Admin';
  const canAccessWorkflowSettings =
    hasPermission(currentUser, 'modules.workflow_settings') &&
    hasPermission(currentUser, 'workflow_settings.view');

  const visibleGuides = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HELP_GUIDES.filter((g) => {
      if (g.adminOnly && !isAdmin) return false;
      if (g.workflowSettingsOnly && !canAccessWorkflowSettings) return false;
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
  }, [query, isAdmin, canAccessWorkflowSettings, pageKey]);

  return (
    <Modal
      isOpen={helpModalOpen}
      onClose={() => setHelpModalOpen(false)}
      size="xl"
      zIndexClass="z-[125]"
      testId="help-center-modal"
      headerLeft={
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/14 text-blue-700">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Comment ça marche ?"
      subtitle="Guides interactifs, visite guidée et mode découverte PUMA"
      headerRight={
        currentTour ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setHelpModalOpen(false);
              startTour(pageKey);
            }}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            Visite guidée
          </Button>
        ) : undefined
      }
      bodyClassName="flex flex-col p-0 overflow-hidden"
    >
      <SmartDrawerGroup className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SmartDrawerToolbar />

        <div className="grid min-h-0 flex-1 grid-cols-12 divide-x divide-[var(--surface-hairline)] overflow-hidden">
          {/* Left Column: Search + Contextual Step-by-Step SmartDrawers */}
          <section className="col-span-7 flex min-h-0 flex-col space-y-4 overflow-y-auto p-6 custom-scrollbar">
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

            <div className="space-y-2.5">
              {visibleGuides.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--surface-hairline-strong)] py-8 text-center text-xs text-slate-400">
                  Aucun guide ne correspond à « {query} ».
                </div>
              ) : (
                visibleGuides.map((guide) => {
                  const isContextual = guide.pageKeys.includes(pageKey);
                  return (
                    <SmartDrawer
                      key={guide.id}
                      id={`help-${guide.id}`}
                      title={guide.title}
                      icon={<BookOpen className="h-3.5 w-3.5" />}
                      hasChange={isContextual}
                      lastStep={guide.summary}
                      totalItems={guide.steps.length}
                      bodyClassName="bg-[var(--surface-subtle)] p-4"
                    >
                      <ol className="space-y-2.5">
                        {guide.steps.map((step, i) => (
                          <li key={i} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-200">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11px] font-bold text-emerald-700 tabular-nums">
                              {i + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </SmartDrawer>
                  );
                })
              )}
            </div>
          </section>

          {/* Right Column: Discovery Mode & Keyboard Shortcuts SmartDrawer */}
          <aside className="col-span-5 flex min-h-0 flex-col gap-3 overflow-y-auto bg-[var(--surface-subtle)]/35 p-6 custom-scrollbar">
            <div className="liquid-glass flex items-center justify-between gap-3 rounded-xl p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--foreground)]">Mode « Cliquez pour comprendre »</p>
                <p className="mt-0.5 truncate text-xs text-slate-400 opacity-80">
                  Page active : {currentTour?.pageTitle || 'PUMA'}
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

            <SmartDrawer
              id="help-shortcuts"
              title="Raccourcis clavier"
              icon={<Keyboard className="h-3.5 w-3.5" />}
              lastStep="Ctrl+K · Ctrl+B · Shift+? · Échap"
              totalItems={KEYBOARD_SHORTCUTS.length}
              bodyClassName="p-4"
            >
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
            </SmartDrawer>
          </aside>
        </div>
      </SmartDrawerGroup>
    </Modal>
  );
}
