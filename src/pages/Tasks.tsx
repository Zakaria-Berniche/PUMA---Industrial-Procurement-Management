import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Drawer } from '../components/ui/Drawer';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  Clock,
  FileText,
  Plus,
  X,
  ChevronRight,
  SlidersHorizontal,
  CheckCircle2,
  Play,
  Download,
  Lock,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  PauseCircle
} from 'lucide-react';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { generateObjectivePDF } from '../lib/pdfGenerator';
import { TerrainView } from '../components/TerrainView';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import {
  canTransitionObjectiveStatus,
  isObjectiveLaunched,
  isObjectiveLockedTerminal
} from '../lib/workflowStateMachine';
import { evaluateObjectiveSla, resolveObjectiveScope } from '../lib/slaUtils';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import type { ObjectiveStatus, WorkflowScope } from '../types';

type OptionalColumnKey = 'site' | 'assignee' | 'status' | 'sla' | 'priority' | 'progress' | 'dueDate';
type SortKey = 'title' | 'status' | 'sla' | 'priority' | 'progress' | 'dueDate';

const OPTIONAL_COLUMNS: Array<{ key: OptionalColumnKey; label: string }> = [
  { key: 'site', label: 'Site' },
  { key: 'assignee', label: 'Porteur' },
  { key: 'status', label: 'Statut' },
  { key: 'sla', label: 'SLA' },
  { key: 'priority', label: 'Priorité' },
  { key: 'progress', label: 'Avancement' },
  { key: 'dueDate', label: 'Échéance' }
];

const STATUS_SORT_RANK: Record<string, number> = {
  Bloqué: 0,
  'En retard': 1,
  'En validation': 2,
  'En cours': 3,
  Nouveau: 4,
  Terminé: 5,
  Annulé: 6
};

const PRIORITY_SORT_RANK: Record<string, number> = {
  Faible: 0,
  Normale: 1,
  Haute: 2,
  Urgent: 3
};

const SLA_SORT_RANK: Record<string, number> = {
  red: 0,
  orange: 1,
  paused: 2,
  green: 3,
  pending: 4,
  completed: 5
};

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
  const reportConfig = useStore((state) => state.reportConfig);
  const companyInfo = useStore((state) => state.companyInfo);
  const privacyMode = useStore((state) => state.privacyMode);
  const updateObjectiveStatus = useStore((state) => state.updateObjectiveStatus);
  const showToast = useStore((state) => state.showToast);
  const { tasksFilters, setTasksFilters, resetTasksFilters } = useStore();

  const memoObjectives = useMemo(() => objectives || [], [objectives]);
  const memoSites = useMemo(() => sites || [], [sites]);
  const memoUsers = useMemo(() => users || [], [users]);
  const userScope = getScope(currentUser);
  const visibleSites = useMemo(
    () => getVisibleSites(memoSites, currentUser, userScope),
    [memoSites, currentUser, userScope]
  );

  const filter = tasksFilters.statusFilter;
  const siteFilter = tasksFilters.siteFilter;
  const priorityFilter = tasksFilters.priorityFilter;
  const scopeFilter = tasksFilters.scopeFilter || 'all';
  const assigneeFilter = tasksFilters.assigneeFilter || 'all';
  const slaFilter = tasksFilters.slaFilter || 'all';
  const setFilter = (v: string) => setTasksFilters({ statusFilter: v });
  const setSiteFilter = (v: string) => setTasksFilters({ siteFilter: v });
  const setPriorityFilter = (v: string) => setTasksFilters({ priorityFilter: v });
  const setScopeFilter = (v: 'all' | WorkflowScope) => setTasksFilters({ scopeFilter: v });
  const setAssigneeFilter = (v: string) => setTasksFilters({ assigneeFilter: v });
  const setSlaFilter = (v: 'all' | 'green' | 'orange' | 'red' | 'paused') => setTasksFilters({ slaFilter: v });

  const [nowRefMs] = useState(() => Date.now());
  const [sortKey, setSortKey] = useState<SortKey>('dueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isFiltersDrawerOpen, setIsFiltersDrawerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [visibleCols, setVisibleCols] = useState<Record<OptionalColumnKey, boolean>>({
    site: true,
    assignee: true,
    status: true,
    sla: true,
    priority: true,
    progress: true,
    dueDate: true
  });

  const handleToggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'priority' || key === 'progress' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 opacity-45" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-emerald-600" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-emerald-600" aria-hidden="true" />
    );
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTaskId = searchParams.get('taskId');
  const [localSelectedTaskId, setLocalSelectedTaskId] = useState<string | null>(null);
  const selectedTaskId = localSelectedTaskId ?? urlTaskId;

  const setSelectedTaskId = (id: string | null) => {
    setLocalSelectedTaskId(id);
  };

  const handleCloseDetails = () => {
    setLocalSelectedTaskId(null);
    if (urlTaskId) {
      setSearchParams((params) => {
        const newParams = new URLSearchParams(params);
        newParams.delete('taskId');
        return newParams;
      });
    }
  };

  const filteredObjectives = useMemo(() => {
    const filtered = memoObjectives.filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;

      if (filter === 'active' && t.status === 'Terminé') return false;
      if (filter === 'completed' && t.status !== 'Terminé') return false;
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (scopeFilter !== 'all' && resolveObjectiveScope(t, workflowTemplates) !== scopeFilter) return false;
      if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;
      if (slaFilter !== 'all' && evaluateObjectiveSla(t, nowRefMs).level !== slaFilter) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const site = memoSites.find((s) => s.id === t.siteId);
        const assignee = memoUsers.find((u) => u.id === t.assigneeId);
        const matches =
          t.title.toLowerCase().includes(query) ||
          (t.description || '').toLowerCase().includes(query) ||
          (site?.name || '').toLowerCase().includes(query) ||
          (assignee?.name || '').toLowerCase().includes(query) ||
          t.id.toLowerCase().includes(query);
        if (!matches) return false;
      }

      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'title':
          return a.title.localeCompare(b.title, 'fr') * dir;
        case 'status':
          return ((STATUS_SORT_RANK[a.status] ?? 99) - (STATUS_SORT_RANK[b.status] ?? 99)) * dir;
        case 'priority':
          return ((PRIORITY_SORT_RANK[a.priority] ?? 0) - (PRIORITY_SORT_RANK[b.priority] ?? 0)) * dir;
        case 'progress': {
          const pctA =
            (a.workflow?.length || 0) > 0
              ? (a.workflow || []).filter((s) => s.status === 'Validé').length / a.workflow.length
              : 0;
          const pctB =
            (b.workflow?.length || 0) > 0
              ? (b.workflow || []).filter((s) => s.status === 'Validé').length / b.workflow.length
              : 0;
          return (pctA - pctB) * dir;
        }
        case 'sla': {
          const slaA = evaluateObjectiveSla(a, nowRefMs);
          const slaB = evaluateObjectiveSla(b, nowRefMs);
          const diff = (SLA_SORT_RANK[slaA.level] ?? 9) - (SLA_SORT_RANK[slaB.level] ?? 9);
          return (diff !== 0 ? diff : slaA.remainingMs - slaB.remainingMs) * dir;
        }
        case 'dueDate':
        default:
          return (new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()) * dir;
      }
    });
  }, [
    memoObjectives,
    filter,
    siteFilter,
    priorityFilter,
    scopeFilter,
    assigneeFilter,
    slaFilter,
    searchQuery,
    memoSites,
    memoUsers,
    workflowTemplates,
    currentUser,
    userScope,
    nowRefMs,
    sortKey,
    sortDir
  ]);

  const canCreate = hasPermission?.(currentUser, 'tasks.create') ?? false;
  const canEdit = hasPermission?.(currentUser, 'tasks.edit') ?? false;
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const activeFilterChips: Array<{ id: string; label: string; onRemove: () => void }> = [];
  if (filter !== 'all') {
    activeFilterChips.push({
      id: 'status',
      label: filter === 'active' ? 'Statut : En cours' : 'Statut : Atteintes',
      onRemove: () => setFilter('all')
    });
  }
  if (siteFilter !== 'all') {
    const sName = visibleSites.find((s) => s.id === siteFilter)?.name || siteFilter;
    activeFilterChips.push({
      id: 'site',
      label: `Site : ${sName}`,
      onRemove: () => setSiteFilter('all')
    });
  }
  if (priorityFilter !== 'all') {
    activeFilterChips.push({
      id: 'priority',
      label: `Priorité : ${priorityFilter}`,
      onRemove: () => setPriorityFilter('all')
    });
  }
  if (scopeFilter !== 'all') {
    activeFilterChips.push({
      id: 'scope',
      label: `Périmètre : ${scopeFilter === 'ACHATS LOCAUX' ? 'Achats Locaux' : scopeFilter === 'COMEX' ? 'COMEX' : 'Transversal'}`,
      onRemove: () => setScopeFilter('all')
    });
  }
  if (assigneeFilter !== 'all') {
    const aName = memoUsers.find((u) => u.id === assigneeFilter)?.name || assigneeFilter;
    activeFilterChips.push({
      id: 'assignee',
      label: `Porteur : ${aName}`,
      onRemove: () => setAssigneeFilter('all')
    });
  }
  if (slaFilter !== 'all') {
    const slaLabels: Record<string, string> = {
      red: 'Dépassé',
      orange: 'Vigilance ≤ 25 %',
      paused: 'En attente tiers',
      green: 'Conforme'
    };
    activeFilterChips.push({
      id: 'sla',
      label: `SLA : ${slaLabels[slaFilter] || slaFilter}`,
      onRemove: () => setSlaFilter('all')
    });
  }
  if (searchQuery.trim()) {
    activeFilterChips.push({
      id: 'search',
      label: `Recherche : « ${searchQuery.trim()} »`,
      onRemove: () => setSearchQuery('')
    });
  }

  const drawerBadgeCount =
    (siteFilter !== 'all' ? 1 : 0) +
    (priorityFilter !== 'all' ? 1 : 0) +
    (scopeFilter !== 'all' ? 1 : 0) +
    (assigneeFilter !== 'all' ? 1 : 0) +
    (slaFilter !== 'all' ? 1 : 0) +
    Object.values(visibleCols).filter((v) => !v).length;

  const selectedObjectives = useMemo(
    () => filteredObjectives.filter((o) => selectedIds.has(o.id)),
    [filteredObjectives, selectedIds]
  );

  const canBulkStart = useMemo(
    () =>
      selectedObjectives.some(
        (o) => o.status !== 'En cours' && canTransitionObjectiveStatus(o.status, 'En cours').allowed
      ),
    [selectedObjectives]
  );

  const canBulkComplete = useMemo(
    () =>
      selectedObjectives.some(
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

  const handleBulkStatus = async (newStatus: ObjectiveStatus) => {
    if (!canEdit || selectedObjectives.length === 0) return;

    const eligible = selectedObjectives.filter(
      (o) => o.status !== newStatus && canTransitionObjectiveStatus(o.status, newStatus).allowed
    );
    const skippedCount = selectedObjectives.length - eligible.length;

    if (eligible.length === 0) {
      showToast({
        message: 'Action impossible : les tâches sélectionnées sont déjà engagées à une étape ultérieure ou verrouillées.',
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
            ? `${succeededCount} opération(s) avancée(s) vers « ${newStatus} » (${skippedCount} déjà verrouillée(s) ignorée(s))`
            : `${succeededCount} opération(s) avancée(s) vers « ${newStatus} »`,
        type: 'success'
      });
    }
  };

  const handleExportCsv = () => {
    const rowsToExport = selectedObjectives.length > 0 ? selectedObjectives : filteredObjectives;
    const header = ['ID', 'Titre', 'Périmètre', 'Type', 'Site', 'Porteur', 'Statut', 'SLA', 'Priorité', 'Échéance'];
    const lines = [
      header.map(sanitizeCsvCell).join(','),
      ...rowsToExport.map((o) => {
        const site = memoSites.find((s) => s.id === o.siteId)?.name || '';
        const assignee = memoUsers.find((u) => u.id === o.assigneeId)?.name || '';
        const scope = resolveObjectiveScope(o, workflowTemplates);
        const sla = evaluateObjectiveSla(o, nowRefMs);
        return [
          o.id,
          o.title,
          scope,
          o.type,
          site,
          assignee,
          o.status,
          sla.label,
          o.priority,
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
    showToast({ message: `${rowsToExport.length} opération(s) exportée(s) en CSV`, type: 'info' });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 pb-6 animate-in fade-in duration-200">
      {/* Cockpit Sticky Header: Single Primary CTA + Smart CSV + Drawer Filters Trigger */}
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Opérations</h1>
            <Badge variant="secondary" className="tabular-nums">
              {filteredObjectives.length}
            </Badge>
            <InfoTooltip
              title="Cockpit Opérations"
              definition="Tableau pleine largeur à colonnes épinglées (Opération et Actions fixes) avec filtres en tiroir et édition par panneau latéral."
              howTo="Utilisez la barre de recherche supérieure pour filtrer instantanément, ou ouvrez le tiroir « Filtres & colonnes ». Cliquez sur une ligne pour ouvrir sa fiche."
              impact="Accélère le traitement quotidien tout en éliminant tout défilement horizontal global."
            />
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Suivi structuré pleine largeur, workflow à sens unique et édition par tiroir latéral
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsFiltersDrawerOpen(true)}
            className="h-10"
            data-tour="tasks-filters"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filtres & colonnes
            {drawerBadgeCount > 0 && (
              <Badge variant="success" className="ml-1 px-1.5 py-0 text-[10px] tabular-nums">
                {drawerBadgeCount}
              </Badge>
            )}
          </Button>

          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} className="h-10">
            <Download className="h-4 w-4" aria-hidden="true" />
            {selectedObjectives.length > 0 ? `CSV (${selectedObjectives.length})` : 'CSV'}
          </Button>

          {canCreate && (
            <div data-tour="tasks-new">
              <Button type="button" onClick={() => setIsModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouvelle opération
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Lightweight Segmented Status Switch + Active Removable Filter Chips */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <div className="liquid-pill inline-flex rounded-xl p-1" role="group" aria-label="Filtre de statut">
          {[
            { id: 'all', label: 'Toutes' },
            { id: 'active', label: 'En cours' },
            { id: 'completed', label: 'Atteintes' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[34px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700"
              >
                {chip.label}
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Retirer le filtre ${chip.label}`}
                  className="cursor-pointer rounded-full p-0.5 hover:bg-emerald-500/20"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                resetTasksFilters();
                setSearchQuery('');
              }}
              className="cursor-pointer text-xs font-medium text-slate-400 hover:text-red-500"
            >
              Tout effacer
            </button>
          </div>
        )}
      </div>

      {/* Desktop Cockpit Table (Sticky Header + Sticky First & Last Columns — Zero Global Horizontal Scroll) */}
      <div
        data-tour="tasks-list"
        className="liquid-glass hidden min-h-0 flex-1 flex-col overflow-hidden rounded-2xl md:flex"
      >
        {filteredObjectives.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 py-16 text-center">
            <FileText className="mb-3 h-10 w-10 text-slate-400/50" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-100">Aucune opération trouvée</h3>
            <p className="mt-1 max-w-sm text-sm text-slate-400">
              {activeFilterChips.length > 0
                ? 'Essayez d’élargir ou réinitialiser vos filtres actifs.'
                : 'Utilisez « Nouvelle opération » en haut à droite pour démarrer un dossier industriel.'}
            </p>
            {activeFilterChips.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  resetTasksFilters();
                  setSearchQuery('');
                }}
              >
                Réinitialiser les filtres
              </Button>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-auto custom-scrollbar">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead className="sticky top-0 z-20 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] backdrop-blur-xl">
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="sticky-col-left w-[300px] px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        aria-label="Tout sélectionner"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 cursor-pointer accent-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleToggleSort('title')}
                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-50"
                      >
                        Opération
                        {renderSortIcon('title')}
                      </button>
                    </div>
                  </th>
                  {visibleCols.site && <th className="px-4 py-3.5">Site</th>}
                  {visibleCols.assignee && <th className="px-4 py-3.5">Porteur</th>}
                  {visibleCols.status && (
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('status')}
                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-50"
                      >
                        Statut
                        {renderSortIcon('status')}
                      </button>
                    </th>
                  )}
                  {visibleCols.sla && (
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('sla')}
                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-50"
                      >
                        SLA
                        {renderSortIcon('sla')}
                      </button>
                    </th>
                  )}
                  {visibleCols.priority && (
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('priority')}
                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-50"
                      >
                        Priorité
                        {renderSortIcon('priority')}
                      </button>
                    </th>
                  )}
                  {visibleCols.progress && (
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('progress')}
                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-50"
                      >
                        Avancement
                        {renderSortIcon('progress')}
                      </button>
                    </th>
                  )}
                  {visibleCols.dueDate && (
                    <th className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('dueDate')}
                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-50"
                      >
                        Échéance
                        {renderSortIcon('dueDate')}
                      </button>
                    </th>
                  )}
                  <th className="sticky-col-right w-[112px] px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {filteredObjectives.map((objective) => {
                  const site = memoSites.find((s) => s.id === objective.siteId);
                  const assignee = memoUsers.find((u) => u.id === objective.assigneeId);
                  const manager = memoUsers.find((u) => u.id === objective.managerId);
                  const totalSteps = objective.workflow?.length || 0;
                  const doneSteps = (objective.workflow || []).filter((s) => s.status === 'Validé').length;
                  const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
                  const pctStep = Math.round((pct / 100) * 20) * 5;
                  const isOverdue = new Date(objective.dueDate).getTime() < nowRefMs && objective.status !== 'Terminé';
                  const isSelected = selectedIds.has(objective.id);
                  const isLaunched = isObjectiveLaunched(objective.status);
                  const isTerminal = isObjectiveLockedTerminal(objective.status);
                  const objScope = resolveObjectiveScope(objective, workflowTemplates);
                  const slaEval = evaluateObjectiveSla(objective, nowRefMs);
                  const slaBadgeCls =
                    slaEval.level === 'paused'
                      ? 'border-blue-500/25 bg-blue-500/12 text-blue-700'
                      : slaEval.level === 'red'
                        ? 'border-red-500/25 bg-red-500/12 text-red-700'
                        : slaEval.level === 'orange'
                          ? 'border-amber-500/30 bg-amber-500/14 text-amber-700'
                          : slaEval.level === 'green' || slaEval.level === 'completed'
                            ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-700'
                            : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-400';

                  return (
                    <tr
                      key={objective.id}
                      onClick={() => setSelectedTaskId(objective.id)}
                      className={`group cursor-pointer transition-colors hover:bg-[var(--surface-subtle)] ${
                        isSelected ? 'bg-emerald-500/[0.06]' : ''
                      }`}
                    >
                      {/* Sticky Left Column: Checkbox + Title + ID */}
                      <td className="sticky-col-left px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            aria-label={`Sélectionner ${objective.title}`}
                            checked={isSelected}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleRow(objective.id)}
                            className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
                          />
                          <div className="min-w-0 max-w-[240px]">
                            <p className="truncate text-sm font-semibold text-slate-50 group-hover:text-emerald-600">
                              {objective.title}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span
                                className={`inline-flex shrink-0 rounded-md px-1.5 py-0 text-[10px] font-semibold ${
                                  objScope === 'COMEX'
                                    ? 'bg-blue-500/12 text-blue-700'
                                    : objScope === 'TRANSVERSAL'
                                      ? 'bg-amber-500/12 text-amber-700'
                                      : 'bg-emerald-500/12 text-emerald-700'
                                }`}
                              >
                                {objScope === 'COMEX' ? 'COMEX' : objScope === 'TRANSVERSAL' ? 'Transv.' : 'Local'}
                              </span>
                              <p className="truncate font-mono text-[11px] text-slate-400">
                                #{objective.id.slice(-6).toUpperCase()} · {objective.type}
                              </p>
                            </div>
                          </div>
                        </div>
                      </td>

                      {visibleCols.site && (
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-300">{site?.name || '—'}</td>
                      )}

                      {visibleCols.assignee && (
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <Avatar className="h-7 w-7 border border-[var(--surface-hairline)]">
                              <AvatarImage src={assignee?.avatar} />
                              <AvatarFallback className="text-[10px]">
                                {assignee?.name?.charAt(0) || '?'}
                              </AvatarFallback>
                            </Avatar>
                            <span className="max-w-[130px] truncate text-xs text-slate-200">
                              {assignee?.name || 'Non assigné'}
                            </span>
                          </div>
                        </td>
                      )}

                      {visibleCols.status && (
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="inline-flex items-center gap-1.5">
                            <Badge
                              variant={
                                objective.status === 'Terminé'
                                  ? 'success'
                                  : objective.status === 'Bloqué' || objective.status === 'En retard'
                                    ? 'destructive'
                                    : objective.status === 'En validation'
                                      ? 'warning'
                                      : 'default'
                              }
                            >
                              {objective.status}
                            </Badge>
                            {isLaunched && (
                              <span
                                title={
                                  isTerminal
                                    ? 'Statut final verrouillé définitivement'
                                    : 'Tâche lancée : retour arrière verrouillé'
                                }
                                className="inline-flex text-slate-400"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        </td>
                      )}

                      {visibleCols.sla && (
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${slaBadgeCls}`}
                          >
                            {slaEval.level === 'paused' ? (
                              <PauseCircle className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Clock className="h-3 w-3" aria-hidden="true" />
                            )}
                            {slaEval.label}
                          </span>
                        </td>
                      )}

                      {visibleCols.priority && (
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <Badge
                            variant={
                              objective.priority === 'Urgent'
                                ? 'destructive'
                                : objective.priority === 'Haute'
                                  ? 'warning'
                                  : 'secondary'
                            }
                          >
                            {objective.priority}
                          </Badge>
                        </td>
                      )}

                      {visibleCols.progress && (
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                              <div className={`h-full rounded-full bg-emerald-500 w-p-${pctStep}`} />
                            </div>
                            <span className={`text-xs font-medium text-slate-300 tabular-nums ${maskClass}`}>
                              {pct}%
                            </span>
                          </div>
                        </td>
                      )}

                      {visibleCols.dueDate && (
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs tabular-nums ${
                              isOverdue ? 'font-semibold text-red-500' : 'text-slate-300'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                            {format(new Date(objective.dueDate), 'dd MMM yyyy', { locale: fr })}
                          </span>
                        </td>
                      )}

                      {/* Sticky Right Column: Actions */}
                      <td className="sticky-col-right px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              generateObjectivePDF(
                                objective,
                                site,
                                assignee,
                                manager,
                                memoUsers,
                                reportConfig,
                                companyInfo
                              );
                            }}
                            aria-label={`Ouvrir le rapport PDF de ${objective.title}`}
                            title="Rapport PDF"
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-emerald-500"
                          >
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTaskId(objective.id);
                            }}
                            aria-label={`Ouvrir la fiche de ${objective.title}`}
                            title="Ouvrir le tiroir"
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
                          >
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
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
      </div>

      {/* Mobile Touch-First Field View */}
      <div className="md:hidden">
        <TerrainView objectives={filteredObjectives} onSelectTask={(id) => setSelectedTaskId(id)} />
      </div>

      {/* Floating Contextual Bulk Action Bar (strictly forward-only actions, no duplicate CSV button) */}
      {selectedIds.size > 0 && canEdit && (canBulkStart || canBulkComplete) && (
        <div
          role="region"
          aria-label="Actions groupées"
          className="liquid-glass-strong fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-emerald-500/35 px-4 py-2.5 animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <span className="pr-2 text-xs font-semibold text-slate-50 tabular-nums">
            {selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}
          </span>
          <span className="h-5 w-px bg-[var(--surface-hairline-strong)]" />
          {canBulkStart && (
            <Button type="button" variant="outline" size="sm" onClick={() => handleBulkStatus('En cours')}>
              <Play className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" /> Lancer
            </Button>
          )}
          {canBulkComplete && (
            <Button type="button" size="sm" onClick={() => handleBulkStatus('Terminé')}>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Marquer atteint
            </Button>
          )}
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            aria-label="Annuler la sélection"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Slide-Over Filters & Column Visibility Drawer (Task 1) */}
      <Drawer
        isOpen={isFiltersDrawerOpen}
        onClose={() => setIsFiltersDrawerOpen(false)}
        size="md"
        headerLeft={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title="Filtres & colonnes"
        subtitle="Personnalisez l’affichage du tableau sans encombrer la barre d’outils"
        bodyClassName="p-6 space-y-6"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                resetTasksFilters();
                setVisibleCols({
                  site: true,
                  assignee: true,
                  status: true,
                  sla: true,
                  priority: true,
                  progress: true,
                  dueDate: true
                });
              }}
            >
              Réinitialiser
            </Button>
            <Button type="button" size="sm" onClick={() => setIsFiltersDrawerOpen(false)}>
              Appliquer
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="tasks-filter-site" className="text-xs font-semibold text-slate-300">
              Site d’exploitation
            </label>
            <select
              id="tasks-filter-site"
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
            >
              <option value="all">Tous mes sites ({visibleSites.length})</option>
              {visibleSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tasks-filter-scope" className="text-xs font-semibold text-slate-300">
              Périmètre métier
            </label>
            <select
              id="tasks-filter-scope"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | WorkflowScope)}
              className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
            >
              <option value="all">Tous périmètres</option>
              <option value="ACHATS LOCAUX">Achats Locaux</option>
              <option value="COMEX">COMEX</option>
              <option value="TRANSVERSAL">Transversal</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tasks-filter-sla" className="text-xs font-semibold text-slate-300">
              État SLA temps réel
            </label>
            <select
              id="tasks-filter-sla"
              value={slaFilter}
              onChange={(e) => setSlaFilter(e.target.value as 'all' | 'green' | 'orange' | 'red' | 'paused')}
              className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
            >
              <option value="all">Tous états SLA</option>
              <option value="red">SLA dépassé (Rouge)</option>
              <option value="orange">Vigilance ≤ 25 % (Orange)</option>
              <option value="paused">En attente tiers (Pause SLA)</option>
              <option value="green">SLA conforme &gt; 25 % (Vert)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tasks-filter-assignee" className="text-xs font-semibold text-slate-300">
              Porteur assigné
            </label>
            <select
              id="tasks-filter-assignee"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
            >
              <option value="all">Tous les porteurs</option>
              {memoUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tasks-filter-priority" className="text-xs font-semibold text-slate-300">
              Priorité
            </label>
            <select
              id="tasks-filter-priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
            >
              <option value="all">Toutes priorités</option>
              <option value="Faible">Faible</option>
              <option value="Normale">Normale</option>
              <option value="Haute">Haute</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>
        </div>

        <div className="space-y-2 border-t border-[var(--surface-hairline)] pt-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Colonnes affichées</p>
          <div className="space-y-1">
            {OPTIONAL_COLUMNS.map((col) => (
              <label
                key={col.key}
                className="flex min-h-[40px] cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-[var(--surface-subtle)]"
              >
                <span>{col.label}</span>
                <input
                  type="checkbox"
                  checked={visibleCols[col.key]}
                  onChange={(e) => setVisibleCols((prev) => ({ ...prev, [col.key]: e.target.checked }))}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            ))}
          </div>
        </div>
      </Drawer>

      <NewTaskModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={handleCloseDetails} />
    </div>
  );
}
