import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  Lock,
  PauseCircle,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Send,
  X,
  Inbox,
  Layers
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { NewTaskModal } from '../components/NewTaskModal';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import { DuplicateOperationModal } from '../components/operations/DuplicateOperationModal';
import { NeedRequestsPortalModal } from '../components/operations/NeedRequestsPortalModal';
import { BusinessRegistriesModal } from '../components/operations/BusinessRegistriesModal';
import { formatRecurrenceSummaryFr } from '../lib/recurrenceUtils';
import { OperationsTableSkeleton } from '../components/operations/OperationsSkeleton';
import {
  computeOperationProgress,
  formatOperationSlaDisplay,
  getFlowBadgeMeta,
  matchesOperationSlaFilter,
  matchesOperationTypeFilter,
  normalizeSlaFilter,
  normalizeTypeFilter,
  OPERATION_SLA_OPTIONS,
  OPERATION_SORT_OPTIONS,
  OPERATION_TYPE_OPTIONS,
  sortOperations,
  type OperationSlaFilter,
  type OperationSortKey,
  type OperationTypeFilter
} from '../components/operations/operationsHelpers';
import { canViewObjective } from '../lib/scope';
import { evaluateObjectiveSla, resolveObjectiveScope } from '../lib/slaUtils';
import { normalizeForSearch } from '../lib/textNormalization';
import {
  canTransitionObjectiveStatus,
  isObjectiveLaunched,
  isObjectiveLockedTerminal
} from '../lib/workflowStateMachine';
import type { NeedRequest, Objective, ObjectiveStatus } from '../types';

function sanitizeCsvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function Tasks() {
  const objectives = useStore((state) => state.objectives);
  const sites = useStore((state) => state.sites);
  const users = useStore((state) => state.users);
  const workflowTemplates = useStore((state) => state.workflowTemplates);
  const searchQuery = useStore((state) => state.searchQuery) || '';
  const setSearchQuery = useStore((state) => state.setSearchQuery);
  const currentUser = useStore((state) => state.currentUser);
  const hasPermission = useStore((state) => state.hasPermission);
  const getScope = useStore((state) => state.getScope);
  const privacyMode = useStore((state) => state.privacyMode);
  const isInitialDataLoading = useStore((state) => state.isInitialDataLoading);
  const updateObjectiveStatus = useStore((state) => state.updateObjectiveStatus);
  const showToast = useStore((state) => state.showToast);
  const needRequests = useStore((state) => state.needRequests);
  const budgetMatchConfig = useStore((state) => state.budgetMatchConfig);
  const { tasksFilters, setTasksFilters, resetTasksFilters } = useStore();

  const memoObjectives = useMemo(() => objectives || [], [objectives]);
  const memoSites = useMemo(() => sites || [], [sites]);
  const memoUsers = useMemo(() => users || [], [users]);
  const userScope = getScope(currentUser);

  const typeFilter: OperationTypeFilter = normalizeTypeFilter(tasksFilters.scopeFilter);
  const slaFilter: OperationSlaFilter = normalizeSlaFilter(tasksFilters.slaFilter);
  const statusFilter = tasksFilters.statusFilter || 'all';
  const siteFilter = tasksFilters.siteFilter || 'all';
  const priorityFilter = tasksFilters.priorityFilter || 'all';
  const assigneeFilter = tasksFilters.assigneeFilter || 'all';

  const deferredSearch = useDeferredValue(searchQuery);
  const [sortKey, setSortKey] = useState<OperationSortKey>('sla_urgency');
  const [nowRefMs] = useState(() => Date.now());
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [convertingNeed, setConvertingNeed] = useState<NeedRequest | null>(null);
  const [duplicateEditorSource, setDuplicateEditorSource] = useState<Objective | null>(null);
  const [quickDuplicateSource, setQuickDuplicateSource] = useState<Objective | null>(null);
  const [isNeedPortalOpen, setIsNeedPortalOpen] = useState(false);
  const [isRegistriesOpen, setIsRegistriesOpen] = useState(false);
  const pendingNeedsCount = useMemo(
    () => (needRequests || []).filter((n) => n.status === 'Soumise' || n.status === 'En qualification').length,
    [needRequests]
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkClose, setConfirmBulkClose] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTaskId = searchParams.get('taskId');
  const [localSelectedTaskId, setLocalSelectedTaskId] = useState<string | null>(null);
  const selectedTaskId = localSelectedTaskId ?? urlTaskId;

  // '/' keyboard shortcut focuses the cockpit search input directly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (selectedTaskId || isNewModalOpen || quickDuplicateSource) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTaskId, isNewModalOpen, quickDuplicateSource]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
  };

  const handleCloseDetails = () => {
    setLocalSelectedTaskId(null);
    if (urlTaskId) {
      setSearchParams((params) => {
        const next = new URLSearchParams(params);
        next.delete('taskId');
        return next;
      });
    }
  };

  const scopedVisibleObjectives = useMemo(
    () =>
      memoObjectives.filter(
        (t) => t.type !== 'Consultation Fournisseur' && canViewObjective(t, currentUser, userScope)
      ),
    [memoObjectives, currentUser, userScope]
  );

  const filteredObjectives = useMemo(() => {
    const q = normalizeForSearch(deferredSearch);
    const siteMap = new Map(memoSites.map((s) => [s.id, s.name]));
    const userMap = new Map(memoUsers.map((u) => [u.id, u.name]));

    const filtered = scopedVisibleObjectives.filter((t) => {
      // Honor optional Dashboard drill-down filters (status/site/priority/assignee) seamlessly
      if (statusFilter === 'active' && (t.status === 'Terminé' || t.status === 'Annulé')) return false;
      if (statusFilter === 'completed' && t.status !== 'Terminé') return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'active' &&
        statusFilter !== 'completed' &&
        t.status !== statusFilter
      ) {
        return false;
      }
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;

      if (!matchesOperationTypeFilter(t, typeFilter, workflowTemplates)) return false;
      if (!matchesOperationSlaFilter(t, slaFilter, nowRefMs)) return false;

      if (q) {
        const hay = normalizeForSearch(
          [
            t.title,
            t.id,
            t.internalReference || '',
            t.supplierName || '',
            t.quoteNumber || '',
            t.department || '',
            t.type || '',
            t.customType || '',
            t.description || '',
            ...(t.tags || []),
            siteMap.get(t.siteId) || '',
            userMap.get(t.assigneeId) || ''
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return sortOperations(filtered, sortKey, nowRefMs);
  }, [
    scopedVisibleObjectives,
    statusFilter,
    siteFilter,
    priorityFilter,
    assigneeFilter,
    typeFilter,
    slaFilter,
    deferredSearch,
    memoSites,
    memoUsers,
    workflowTemplates,
    sortKey,
    nowRefMs
  ]);

  const isFilteringStale = searchQuery !== deferredSearch;
  const canCreate = hasPermission?.(currentUser, 'tasks.create') ?? false;
  const canEdit = hasPermission?.(currentUser, 'tasks.edit') ?? false;
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const hasActiveFilters =
    typeFilter !== 'all' ||
    slaFilter !== 'all' ||
    statusFilter !== 'all' ||
    siteFilter !== 'all' ||
    priorityFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const handleResetFiltersWithUndo = () => {
    const prevFilters = { ...tasksFilters };
    const prevQuery = searchQuery;
    resetTasksFilters();
    setSearchQuery('');
    showToast({
      message: 'Filtres réinitialisés',
      type: 'info',
      durationMs: 6000,
      undoLabel: 'Annuler',
      onUndo: () => {
        setTasksFilters(prevFilters);
        setSearchQuery(prevQuery);
      }
    });
  };

  const selectedObjectives = useMemo(
    () => filteredObjectives.filter((o) => selectedIds.has(o.id)),
    [filteredObjectives, selectedIds]
  );

  const eligibleBulkStart = useMemo(
    () =>
      selectedObjectives.filter(
        (o) => o.status === 'Nouveau' && canTransitionObjectiveStatus(o.status, 'En cours').allowed
      ),
    [selectedObjectives]
  );

  const eligibleBulkValidation = useMemo(
    () =>
      selectedObjectives.filter(
        (o) => o.status !== 'En validation' && canTransitionObjectiveStatus(o.status, 'En validation').allowed
      ),
    [selectedObjectives]
  );

  const eligibleBulkClose = useMemo(
    () =>
      selectedObjectives.filter(
        (o) => o.status !== 'Terminé' && canTransitionObjectiveStatus(o.status, 'Terminé').allowed
      ),
    [selectedObjectives]
  );

  const allSelected =
    filteredObjectives.length > 0 && filteredObjectives.every((o) => selectedIds.has(o.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredObjectives.map((o) => o.id)));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkAdvance = async (newStatus: ObjectiveStatus) => {
    if (!canEdit || selectedObjectives.length === 0) return;

    const eligible = selectedObjectives.filter(
      (o) => o.status !== newStatus && canTransitionObjectiveStatus(o.status, newStatus).allowed
    );
    const skippedCount = selectedObjectives.length - eligible.length;

    if (eligible.length === 0) {
      showToast({
        message: 'Action impossible : les opérations sélectionnées sont déjà engagées à une étape ultérieure ou verrouillées.',
        type: 'error',
        durationMs: 6000
      });
      return;
    }

    const results = await Promise.all(eligible.map((o) => updateObjectiveStatus(o.id, newStatus)));
    const succeededCount = results.filter(Boolean).length;
    setSelectedIds(new Set());

    if (succeededCount > 0) {
      showToast({
        message:
          skippedCount > 0
            ? `${succeededCount} opération(s) avancée(s) vers « ${newStatus} » (${skippedCount} verrouillée(s) ignorée(s))`
            : `${succeededCount} opération(s) avancée(s) vers « ${newStatus} »`,
        type: 'success',
        durationMs: 5500
      });
    }
  };

  const handleExportSelectedCsv = () => {
    if (selectedObjectives.length === 0) return;
    const header = ['Référence', 'Titre', 'Flux', 'Périmètre', 'Site', 'Progression', 'Statut', 'SLA', 'Échéance'];
    const lines = [
      header.map(sanitizeCsvCell).join(','),
      ...selectedObjectives.map((o) => {
        const siteName = memoSites.find((s) => s.id === o.siteId)?.name || '';
        const scope = resolveObjectiveScope(o, workflowTemplates);
        const flow = getFlowBadgeMeta(o, workflowTemplates);
        const progress = computeOperationProgress(o);
        const sla = evaluateObjectiveSla(o, nowRefMs);
        return [
          o.internalReference || `#${o.id.slice(-6).toUpperCase()}`,
          o.title,
          flow.label,
          scope,
          siteName,
          `${progress.completedCount}/${progress.totalCount} (${progress.pct}%)`,
          o.status,
          sla.label,
          format(new Date(o.dueDate), 'yyyy-MM-dd')
        ]
          .map(sanitizeCsvCell)
          .join(',');
      })
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `puma-operations-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast({
      message: `${selectedObjectives.length} opération(s) exportée(s) en CSV`,
      type: 'info',
      durationMs: 5000
    });
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-150 lg:overflow-hidden">
      {/* =====================================================================
          ZONE A — Ultra-compact Single-Line Command Bar (~52px)
         ===================================================================== */}
      <section
        aria-label="Barre de commande des opérations"
        className="liquid-glass flex shrink-0 flex-wrap items-center gap-1.5 rounded-2xl px-2.5 py-2 lg:h-[52px] lg:flex-nowrap lg:py-0 2xl:gap-2 2xl:px-3"
      >
        {/* Instant Search with '/' shortcut hint */}
        <div className="relative min-w-[148px] flex-1 sm:w-[152px] sm:flex-none xl:w-[156px] 2xl:w-[240px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Rechercher une opération…"
            aria-label="Rechercher une opération par titre, référence, fournisseur ou code interne"
            className="liquid-input h-8.5 w-full rounded-xl pl-8 pr-8 text-xs text-slate-50 placeholder:text-slate-400"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => handleSearchChange('')}
              aria-label="Effacer la recherche"
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : (
            <kbd
              title="Appuyez sur / pour rechercher ou Ctrl+K pour la palette globale"
              className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 select-none rounded border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
            >
              /
            </kbd>
          )}
        </div>

        <span className="hidden h-5 w-px shrink-0 bg-[var(--surface-hairline-strong)] xl:block" aria-hidden="true" />

        {/* Inline Quick Filter Pills: Flow Type + SLA Status */}
        <div
          data-tour="tasks-filters"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar 2xl:gap-2"
        >
          {/* Flow Type Pills */}
          <div
            role="group"
            aria-label="Filtrer par type de flux"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            {OPERATION_TYPE_OPTIONS.map((opt) => {
              const active = typeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setTasksFilters({
                      scopeFilter: opt.id,
                      // Clear legacy priority drill-down when explicitly switching flow pill
                      priorityFilter: 'all'
                    })
                  }
                  className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-1.5 text-[10.5px] font-medium transition-colors 2xl:px-2.5 2xl:text-[11px] ${
                    active
                      ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="h-4 w-px shrink-0 bg-[var(--surface-hairline-strong)]" aria-hidden="true" />

          {/* SLA Status Pills */}
          <div
            role="group"
            aria-label="Filtrer par statut SLA"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            {OPERATION_SLA_OPTIONS.map((opt) => {
              const active = slaFilter === opt.id;
              const activeStyle =
                opt.id === 'overdue'
                  ? 'bg-red-500/14 font-semibold text-red-700 shadow-xs'
                  : opt.id === 'at_risk'
                    ? 'bg-amber-500/16 font-semibold text-amber-800 shadow-xs'
                    : opt.id === 'paused'
                      ? 'bg-blue-500/14 font-semibold text-blue-700 shadow-xs'
                      : 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs';

              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setTasksFilters({
                      slaFilter: opt.id,
                      // Clear legacy status drill-down so SLA pill is authoritative
                      statusFilter: 'all'
                    })
                  }
                  className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-1.5 text-[10.5px] font-medium transition-colors 2xl:px-2.5 2xl:text-[11px] ${
                    active ? activeStyle : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Discreet Sort + Reset (when active) + Single Primary CTA */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="relative flex items-center">
            <ArrowUpDown
              className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
            <select
              aria-label="Trier les opérations"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as OperationSortKey)}
              className="liquid-input h-8.5 w-[108px] cursor-pointer rounded-xl pl-6.5 pr-1.5 text-[11px] font-medium 2xl:w-[126px] 2xl:pl-7 2xl:pr-2.5"
            >
              {OPERATION_SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFiltersWithUndo}
              aria-label="Réinitialiser les filtres"
              title="Réinitialiser tous les filtres"
              className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-300 transition-colors hover:bg-[var(--surface-subtle-hover)] hover:text-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {budgetMatchConfig?.needRequestsPortalEnabled !== false && (
            <button
              type="button"
              onClick={() => setIsNeedPortalOpen(true)}
              title="Demandes envoyées par les sites"
              className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
            >
              <Inbox className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
              <span className="hidden xl:inline">Demandes</span>
              {pendingNeedsCount > 0 && (
                <span className="rounded-full bg-blue-500/15 px-1.5 text-[10px] font-bold text-blue-700 tabular-nums">
                  {pendingNeedsCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsRegistriesOpen(true)}
            title="Fournisseurs, budgets, contrats et imports"
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
          >
            <Layers className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
            <span className="hidden xl:inline">Registres</span>
          </button>

          {canCreate && (
            <div data-tour="tasks-new" className="shrink-0">
              <Button
                type="button"
                size="sm"
                className="min-h-[34px] h-8.5 px-2.5 text-[11px] font-semibold 2xl:px-3 2xl:text-xs"
                onClick={() => {
                  setConvertingNeed(null);
                  setDuplicateEditorSource(null);
                  setIsNewModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Nouvelle opération
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          ZONE B — High-Density Operational Table (flex-1 min-h-0, internal Y scroll, 0 X scroll)
         ===================================================================== */}
      <section
        aria-label="Liste des opérations"
        data-tour="tasks-list"
        className="liquid-glass flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl"
      >
        {isInitialDataLoading && scopedVisibleObjectives.length === 0 ? (
          <OperationsTableSkeleton rows={9} />
        ) : filteredObjectives.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-slate-400">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-sm font-semibold text-slate-50">Aucune opération trouvée</h2>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              {hasActiveFilters
                ? 'Modifiez votre recherche ou effacez les filtres.'
                : 'Cliquez sur « + Nouvelle opération » pour créer votre première opération.'}
            </p>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={handleResetFiltersWithUndo}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Réinitialiser les filtres
              </Button>
            )}
          </div>
        ) : (
          <div
            ref={tableScrollRef}
            className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar transition-opacity duration-150 ${
              isFilteringStale ? 'opacity-70' : 'opacity-100'
            }`}
          >
            <table className="w-full table-fixed border-collapse text-left">
              <thead className="sticky top-0 z-10 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] backdrop-blur-xl">
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="w-auto px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        aria-label="Tout sélectionner"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
                      />
                      <span>Opération</span>
                      <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300 tabular-nums">
                        {filteredObjectives.length}
                      </span>
                    </div>
                  </th>
                  <th className="w-[148px] px-3 py-2.5 xl:w-[168px]">Type &amp; Statut</th>
                  <th className="w-[144px] px-3 py-2.5 xl:w-[164px]">Avancement</th>
                  <th className="w-[184px] px-3 py-2.5 xl:w-[214px]">Délai</th>
                  <th className="w-[122px] px-4 py-2.5 text-right xl:w-[132px]">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {filteredObjectives.map((objective) => {
                  const site = memoSites.find((s) => s.id === objective.siteId);
                  const flow = getFlowBadgeMeta(objective, workflowTemplates);
                  const progress = computeOperationProgress(objective);
                  const slaDisplay = formatOperationSlaDisplay(objective, nowRefMs);
                  const isSelected = selectedIds.has(objective.id);
                  const isLaunched = isObjectiveLaunched(objective.status);
                  const isTerminal = isObjectiveLockedTerminal(objective.status);
                  const refCode = objective.internalReference || `#${objective.id.slice(-6).toUpperCase()}`;

                  return (
                    <tr
                      key={objective.id}
                      tabIndex={0}
                      onClick={() => setLocalSelectedTaskId(objective.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setLocalSelectedTaskId(objective.id);
                        }
                      }}
                      className={`group cursor-pointer transition-colors hover:bg-[var(--surface-subtle)] focus-visible:bg-[var(--surface-subtle)] focus-visible:outline-none ${
                        isSelected ? 'bg-emerald-500/[0.06]' : ''
                      }`}
                    >
                      {/* Col 1: Checkbox + Ref & Title + Compact Category/Domain subtitle */}
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            aria-label={`Sélectionner ${objective.title}`}
                            checked={isSelected}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleRow(objective.id)}
                            className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-slate-50 transition-colors group-hover:text-emerald-700">
                                {objective.title}
                              </span>
                              {isLaunched && (
                                <span
                                  title={
                                    isTerminal
                                      ? 'Opération clôturée et verrouillée définitivement'
                                      : 'Opération engagée : retour arrière verrouillé'
                                  }
                                  className="inline-flex shrink-0 text-slate-400"
                                >
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                              {objective.recurrence && (
                                <span
                                  title={
                                    objective.recurrence.isActive
                                      ? `Automatisée : ${formatRecurrenceSummaryFr(objective.recurrence)}`
                                      : `Automatisation en pause (${formatRecurrenceSummaryFr(objective.recurrence)})`
                                  }
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.25 text-[10px] font-semibold ${
                                    objective.recurrence.isActive
                                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
                                      : 'border-amber-500/30 bg-amber-500/10 text-amber-800'
                                  }`}
                                >
                                  <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                  <span className="hidden 2xl:inline">
                                    {objective.recurrence.isActive
                                      ? formatRecurrenceSummaryFr(objective.recurrence)
                                      : 'Auto pause'}
                                  </span>
                                </span>
                              )}
                              {objective.recurrenceSourceId && !objective.recurrence && (
                                <span
                                  title="Opération générée automatiquement par planification récurrente"
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-blue-500/25 bg-blue-500/10 px-1.5 py-0.25 text-[9.5px] font-semibold text-blue-700"
                                >
                                  <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                                  Auto
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              <span className="font-mono font-medium text-slate-300 tabular-nums">{refCode}</span>
                              {' · '}
                              <span>{objective.department}</span>
                              {' · '}
                              <span>{objective.customType || objective.type}</span>
                              {objective.supplierName ? ` · ${objective.supplierName}` : site ? ` · ${site.name}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Col 2: Flux / Type Badge */}
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col items-start gap-0.5">
                          <span
                            className={`inline-flex max-w-full items-center truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold ${flow.className}`}
                          >
                            {flow.label}
                          </span>
                          <span className="truncate text-[10px] font-medium text-slate-400">
                            {objective.status}
                          </span>
                        </div>
                      </td>

                      {/* Col 3: Mini Progress Bar + Micro-step Counter (e.g., 3/7) */}
                      <td className="px-3 py-2.5">
                        <div
                          className="flex items-center gap-2"
                          title={
                            progress.totalMicroSteps > 0
                              ? `${progress.completedMicroSteps}/${progress.totalMicroSteps} micro-étapes · ${progress.completedSteps}/${progress.totalSteps} étapes validées`
                              : `${progress.completedSteps}/${progress.totalSteps} étapes validées`
                          }
                        >
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                            <div
                              className={`h-full rounded-full transition-all w-p-${progress.pctStep} ${
                                slaDisplay.tone === 'red'
                                  ? 'bg-red-500'
                                  : slaDisplay.tone === 'blue'
                                    ? 'bg-blue-500'
                                    : 'bg-emerald-500'
                              }`}
                            />
                          </div>
                          <span className={`shrink-0 text-xs font-semibold text-slate-200 tabular-nums ${maskClass}`}>
                            {progress.completedCount}/{progress.totalCount}
                          </span>
                        </div>
                      </td>

                      {/* Col 4: High-Legibility SLA Remaining / State + Third-Party Pause Tag */}
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col items-start gap-0.5" title={slaDisplay.tooltip}>
                          <span
                            className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${slaDisplay.badgeClass}`}
                          >
                            {slaDisplay.isPausedThirdParty ? (
                              <PauseCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : slaDisplay.tone === 'red' ? (
                              <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{slaDisplay.label}</span>
                          </span>
                          {slaDisplay.isPausedThirdParty && (
                            <span className="text-[10px] font-medium text-blue-700">
                              En pause · attente externe
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Col 5: Quick Duplicate + Open Action */}
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canCreate && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setQuickDuplicateSource(objective);
                              }}
                              aria-label={`Dupliquer ${objective.title}`}
                              title="Dupliquer cette opération"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-transparent text-slate-400 opacity-0 transition-all hover:border-[var(--surface-hairline-strong)] hover:bg-[var(--surface-glass-strong)] hover:text-emerald-700 focus-visible:opacity-100 group-hover:opacity-100"
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLocalSelectedTaskId(objective.id);
                            }}
                            aria-label={`Ouvrir ${objective.title}`}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-transparent px-2.5 text-xs font-semibold text-slate-300 transition-colors group-hover:border-[var(--surface-hairline-strong)] group-hover:bg-[var(--surface-glass-strong)] group-hover:text-emerald-700"
                          >
                            Ouvrir
                            <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* =====================================================================
          FLOATING CONTEXTUAL BULK ACTION BAR (Zero layout push, forward-only)
         ===================================================================== */}
      {selectedIds.size > 0 && (
        <div
          role="region"
          aria-label="Actions groupées sur la sélection"
          className="liquid-glass-strong fixed bottom-4 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-emerald-500/35 px-3.5 py-2 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-150"
        >
          <span className="pr-1 text-xs font-semibold text-slate-50 tabular-nums">
            {selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}
          </span>
          <span className="h-4 w-px bg-[var(--surface-hairline-strong)]" aria-hidden="true" />

          {canEdit && eligibleBulkStart.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[32px] h-8 px-2.5 text-xs"
              onClick={() => handleBulkAdvance('En cours')}
            >
              <Play className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              Démarrer ({eligibleBulkStart.length})
            </Button>
          )}

          {canEdit && eligibleBulkValidation.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[32px] h-8 px-2.5 text-xs"
              onClick={() => handleBulkAdvance('En validation')}
            >
              <Send className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              À valider ({eligibleBulkValidation.length})
            </Button>
          )}

          {canEdit && eligibleBulkClose.length > 0 && (
            <Button
              type="button"
              size="sm"
              className="min-h-[32px] h-8 px-2.5 text-xs"
              onClick={() => setConfirmBulkClose(true)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Terminer ({eligibleBulkClose.length})
            </Button>
          )}

          {canEdit &&
            eligibleBulkStart.length === 0 &&
            eligibleBulkValidation.length === 0 &&
            eligibleBulkClose.length === 0 && (
              <span
                title="Les opérations sélectionnées sont déjà clôturées ou verrouillées : aucun retour arrière n’est possible."
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-slate-400"
              >
                <Lock className="h-3 w-3" aria-hidden="true" />
                Sélection verrouillée
              </span>
            )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-[32px] h-8 px-2.5 text-xs"
            onClick={handleExportSelectedCsv}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            CSV
          </Button>

          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            aria-label="Annuler la sélection"
            title="Effacer la sélection"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Confirmation dialog for irreversible bulk closure */}
      <ConfirmDialog
        isOpen={confirmBulkClose}
        onClose={() => setConfirmBulkClose(false)}
        onConfirm={() => handleBulkAdvance('Terminé')}
        title={`Terminer ${eligibleBulkClose.length} opération${eligibleBulkClose.length > 1 ? 's' : ''} ?`}
        description="Ces opérations passeront en Terminé et ne pourront plus être modifiées."
        variant="default"
        requireCheckboxLabel="Je confirme vouloir terminer la sélection."
        confirmLabel="Terminer"
      />

      {/* Zone C: XL Full-Screen Modals (Create, Inspect/Process, Need Requests Portal & Business Registries) */}
      <NewTaskModal
        isOpen={isNewModalOpen}
        initialNeedRequest={convertingNeed}
        initialDuplicateSource={duplicateEditorSource}
        onClose={() => {
          setIsNewModalOpen(false);
          setConvertingNeed(null);
          setDuplicateEditorSource(null);
        }}
      />
      <OperationDetailsModal
        taskId={selectedTaskId}
        isOpen={!!selectedTaskId}
        onClose={handleCloseDetails}
        onSelectTask={(id) => setLocalSelectedTaskId(id)}
        onDuplicateInEditor={(src) => {
          setConvertingNeed(null);
          setDuplicateEditorSource(src);
          setIsNewModalOpen(true);
        }}
      />
      <DuplicateOperationModal
        source={quickDuplicateSource}
        isOpen={Boolean(quickDuplicateSource)}
        onClose={() => setQuickDuplicateSource(null)}
        zIndexClass="z-[75]"
        onDuplicated={(created, openCreated) => {
          if (openCreated) {
            setLocalSelectedTaskId(created.id);
          }
        }}
        onOpenFullEditor={(src) => {
          setConvertingNeed(null);
          setDuplicateEditorSource(src);
          setIsNewModalOpen(true);
        }}
      />
      <NeedRequestsPortalModal
        isOpen={isNeedPortalOpen}
        onClose={() => setIsNeedPortalOpen(false)}
        onConvertToOperation={(need) => {
          setConvertingNeed(need);
          setIsNewModalOpen(true);
        }}
      />
      <BusinessRegistriesModal
        isOpen={isRegistriesOpen}
        onClose={() => setIsRegistriesOpen(false)}
        onOpenOperation={(id) => setLocalSelectedTaskId(id)}
      />
    </div>
  );
}
