import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Search, CornerDownLeft, Sparkles, PanelLeft, Eye, HelpCircle } from 'lucide-react';
import { useStore } from '../store/useStore';
import { useNavigate } from 'react-router-dom';
import { canViewObjective } from '../lib/scope';
import { matchesNormalizedSearch } from '../lib/textNormalization';
import { NewTaskModal } from './NewTaskModal';
import { isTopModalLayer, pushModalLayer } from './ui/modalStack';

interface CommandItem {
  type: 'action' | 'page' | 'task' | 'template' | 'user';
  label: string;
  subtitle?: string;
  run: () => void;
}

export function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [launchTemplateId, setLaunchTemplateId] = useState<string | null>(null);

  const {
    isAuthenticated,
    objectives,
    users,
    workflowTemplates,
    currentUser,
    hasPermission,
    getScope,
    toggleSidebarCollapsed,
    togglePrivacyMode,
    toggleLearningMode,
    setHelpModalOpen,
    privacyMode,
    sidebarCollapsed
  } = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!isAuthenticated || currentUser?.mustChangePassword) return;
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    const handleCustomOpen = () => {
      if (!isAuthenticated || currentUser?.mustChangePassword) return;
      setIsOpen(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('puma:open-command-palette', handleCustomOpen);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('puma:open-command-palette', handleCustomOpen);
    };
  }, [isAuthenticated, currentUser?.mustChangePassword]);

  const [prevQuery, setPrevQuery] = useState(query);
  if (query !== prevQuery) {
    setPrevQuery(query);
    setSelectedIndex(0);
  }

  const userScope = getScope(currentUser);

  const allItems = useMemo<CommandItem[]>(() => {
    const q = query.trim();

    const quickActions: CommandItem[] = (
      [
        {
          type: 'action' as const,
          label: sidebarCollapsed ? 'Déplier la barre latérale (Ctrl+B)' : 'Replier la barre latérale (Mode Focus · Ctrl+B)',
          subtitle: 'Affichage',
          run: () => toggleSidebarCollapsed()
        },
        {
          type: 'action' as const,
          label: privacyMode ? 'Désactiver le mode confidentialité' : 'Masquer les données sensibles (Œil)',
          subtitle: 'Confidentialité',
          run: () => togglePrivacyMode()
        },
        {
          type: 'action' as const,
          label: 'Ouvrir le guide « Comment ça marche ? »',
          subtitle: 'Didacticiel',
          run: () => setHelpModalOpen(true)
        },
        {
          type: 'action' as const,
          label: 'Activer / désactiver le mode « Cliquez pour comprendre »',
          subtitle: 'Didacticiel',
          run: () => toggleLearningMode()
        }
      ] satisfies CommandItem[]
    ).filter((a) => !q || matchesNormalizedSearch(`${a.label} ${a.subtitle || ''}`, q));

    const pages: CommandItem[] = [
      { name: 'Tableau de bord', path: '/', show: hasPermission(currentUser, 'modules.dashboard') },
      { name: 'Opérations (Tâches)', path: '/tasks', show: hasPermission(currentUser, 'modules.tasks') },
      { name: 'Flux Kanban', path: '/kanban', show: hasPermission(currentUser, 'modules.kanban') },
      { name: 'Calendrier des échéances', path: '/calendar', show: hasPermission(currentUser, 'modules.calendar') },
      { name: 'Analyses & Comparaisons', path: '/analysis', show: hasPermission(currentUser, 'modules.analysis') },
      {
        name: 'Réglages des Fonctionnalités & Workflows',
        path: '/workflow-settings',
        show:
          hasPermission(currentUser, 'modules.workflow_settings') &&
          hasPermission(currentUser, 'workflow_settings.view')
      },
      { name: 'Réglages de l’Application', path: '/settings', show: hasPermission(currentUser, 'modules.admin') },
      { name: 'Mon profil', path: '/profile', show: true }
    ]
      .filter((p) => p.show && (!q || matchesNormalizedSearch(p.name, q)))
      .map((p) => ({
        type: 'page',
        label: p.name,
        subtitle: p.path,
        run: () => navigate(p.path)
      }));

    const objs: CommandItem[] = (objectives || [])
      .filter(
        (o) =>
          canViewObjective(o, currentUser, userScope) &&
          (!q ||
            matchesNormalizedSearch(
              [o.title, o.description || '', o.internalReference || '', o.supplierName || '', o.department || ''].join(' '),
              q
            ))
      )
      .slice(0, 6)
      .map((o) => ({
        type: 'task',
        label: o.title,
        subtitle: `${o.status} · ${o.priority}`,
        run: () => navigate(`/tasks?taskId=${o.id}`)
      }));

    const templates: CommandItem[] = hasPermission(currentUser, 'tasks.create')
      ? (workflowTemplates || [])
          .filter(
            (tpl) =>
              !q ||
              matchesNormalizedSearch(
                [tpl.code || '', tpl.name, tpl.scope || '', tpl.description || ''].join(' '),
                q
              )
          )
          .slice(0, q ? 8 : 4)
          .map((tpl) => ({
            type: 'template',
            label: tpl.code ? `${tpl.code} — ${tpl.name}` : tpl.name,
            subtitle: `${tpl.scope || 'ACHATS LOCAUX'} · ${tpl.estimatedTotalSlaHours || 0}h SLA · Nouveau depuis modèle`,
            run: () => setLaunchTemplateId(tpl.id)
          }))
      : [];

    const usrs: CommandItem[] = (users || [])
      .filter((u) => !q || matchesNormalizedSearch(`${u.name} ${u.email} ${u.department || ''}`, q))
      .slice(0, 4)
      .map((u) => ({
        type: 'user',
        label: u.name,
        subtitle: `${u.role} · ${u.department}`,
        run: () => navigate('/profile')
      }));

    return [...pages, ...objs, ...templates, ...quickActions, ...usrs];
  }, [
    query,
    objectives,
    users,
    workflowTemplates,
    currentUser,
    hasPermission,
    userScope,
    sidebarCollapsed,
    privacyMode,
    toggleSidebarCollapsed,
    togglePrivacyMode,
    toggleLearningMode,
    setHelpModalOpen,
    navigate
  ]);

  useEffect(() => {
    if (!isOpen || allItems.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % allItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + allItems.length) % allItems.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = allItems[selectedIndex];
        if (item) {
          item.run();
          setIsOpen(false);
          setQuery('');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedIndex, allItems]);

  const badgeForType = (type: CommandItem['type']) => {
    if (type === 'page') return { label: 'Page', cls: 'bg-blue-500/12 text-blue-700' };
    if (type === 'task') return { label: 'Opération', cls: 'bg-emerald-500/12 text-emerald-700' };
    if (type === 'template') return { label: 'Modèle', cls: 'bg-teal-500/14 text-teal-700' };
    if (type === 'action') return { label: 'Action', cls: 'bg-amber-500/12 text-amber-700' };
    return { label: 'Membre', cls: 'bg-purple-500/12 text-purple-700' };
  };

  useEffect(() => {
    if (!isOpen) return;
    const layerId = Symbol('global-search');
    const releaseLayer = pushModalLayer(layerId);
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModalLayer(layerId)) {
        e.preventDefault();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onEscape);
      releaseLayer();
    };
  }, [isOpen]);

  const searchModal = isOpen ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Palette de commandes et recherche PUMA"
      className="liquid-scrim fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh] backdrop-blur-md animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsOpen(false);
      }}
    >
      <div className="liquid-modal relative w-full max-w-xl overflow-hidden rounded-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 border-b border-[var(--surface-hairline)] px-4 py-3.5">
              <Search className="h-5 w-5 shrink-0 text-emerald-500" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Aller à une page, chercher une opération ou un modèle (LOC / COMEX)…"
                aria-label="Rechercher dans PUMA"
                className="w-full border-none bg-transparent text-sm text-slate-50 placeholder:text-slate-400 focus:outline-none sm:text-base"
                autoFocus
              />
              <kbd className="select-none rounded-md border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-slate-400">
                ESC
              </kbd>
            </div>

            <div className="max-h-[380px] space-y-1 overflow-y-auto p-2 custom-scrollbar">
              {allItems.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Aucun résultat pour « {query} »
                </div>
              ) : (
                allItems.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const meta = badgeForType(item.type);
                  return (
                    <button
                      key={`${item.type}-${item.label}-${idx}`}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.run();
                        setIsOpen(false);
                        setQuery('');
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/14 text-emerald-700 ring-1 ring-emerald-500/25'
                          : 'text-slate-200 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${meta.cls}`}>
                          {meta.label}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.label}</p>
                          {item.subtitle && <p className="truncate text-[11px] text-slate-400">{item.subtitle}</p>}
                        </div>
                      </div>
                      {isSelected && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-4 py-2 text-[11px] text-slate-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  ↑↓ Naviguer
                </span>
                <span>↵ Exécuter</span>
                <span>Échap Fermer</span>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <PanelLeft className="h-3 w-3" aria-hidden="true" />
                <Eye className="h-3 w-3" aria-hidden="true" />
                <HelpCircle className="h-3 w-3" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
  ) : null;

  return (
    <>
      {searchModal && (typeof document !== 'undefined' ? createPortal(searchModal, document.body) : searchModal)}

      {launchTemplateId && (
        <NewTaskModal
          key={launchTemplateId}
          isOpen
          initialTemplateId={launchTemplateId}
          onClose={() => setLaunchTemplateId(null)}
        />
      )}
    </>
  );
}
