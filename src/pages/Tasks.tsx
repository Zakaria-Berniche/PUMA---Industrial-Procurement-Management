import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  Clock,
  FileText,
  Plus,
  X,
  ChevronRight,
  Columns3,
  CheckCircle2,
  Play,
  Download,
  Search
} from 'lucide-react';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { generateObjectivePDF } from '../lib/pdfGenerator';
import { TerrainView } from '../components/TerrainView';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import type { ObjectiveStatus } from '../types';

type OptionalColumnKey = 'site' | 'assignee' | 'status' | 'priority' | 'progress' | 'dueDate';

const OPTIONAL_COLUMNS: Array<{ key: OptionalColumnKey; label: string }> = [
  { key: 'site', label: 'Site' },
  { key: 'assignee', label: 'Porteur' },
  { key: 'status', label: 'Statut' },
  { key: 'priority', label: 'Priorité' },
  { key: 'progress', label: 'Avancement' },
  { key: 'dueDate', label: 'Échéance' }
];

function sanitizeCsvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function Tasks() {
  const objectives = useStore((state) => state.objectives);
  const sites = useStore((state) => state.sites);
  const users = useStore((state) => state.users);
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
  const setFilter = (v: string) => setTasksFilters({ statusFilter: v });
  const setSiteFilter = (v: string) => setTasksFilters({ siteFilter: v });
  const setPriorityFilter = (v: string) => setTasksFilters({ priorityFilter: v });

  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [visibleCols, setVisibleCols] = useState<Record<OptionalColumnKey, boolean>>({
    site: true,
    assignee: true,
    status: true,
    priority: true,
    progress: true,
    dueDate: true
  });
  const [isColsMenuOpen, setIsColsMenuOpen] = useState(false);
  const colsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  // 300ms debounced toolbar search synced with global query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (localSearch !== searchQuery) {
        setSearchQuery(localSearch);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [localSearch, searchQuery, setSearchQuery]);

  useEffect(() => {
    if (!isColsMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (colsMenuRef.current && !colsMenuRef.current.contains(e.target as Node)) {
        setIsColsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isColsMenuOpen]);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTaskId = searchParams.get('taskId');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(urlTaskId);

  useEffect(() => {
    if (urlTaskId) {
      setSelectedTaskId(urlTaskId);
    }
  }, [urlTaskId]);

  const handleCloseDetails = () => {
    setSelectedTaskId(null);
    setSearchParams((params) => {
      const newParams = new URLSearchParams(params);
      newParams.delete('taskId');
      return newParams;
    });
  };

  const filteredObjectives = useMemo(() => {
    return memoObjectives.filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;

      if (filter === 'active' && t.status === 'Terminé') return false;
      if (filter === 'completed' && t.status !== 'Terminé') return false;
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;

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
  }, [memoObjectives, filter, siteFilter, priorityFilter, searchQuery, memoSites, memoUsers, currentUser, userScope]);

  const canCreate = hasPermission?.(currentUser, 'tasks.create') ?? false;
  const canEdit = hasPermission?.(currentUser, 'tasks.edit') ?? false;
  const maskClass = privacyMode ? 'privacy-mask' : '';

  // Active removable filter badges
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
  if (searchQuery.trim()) {
    activeFilterChips.push({
      id: 'search',
      label: `Recherche : « ${searchQuery.trim()} »`,
      onRemove: () => {
        setLocalSearch('');
        setSearchQuery('');
      }
    });
  }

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

  const handleBulkStatus = (newStatus: ObjectiveStatus) => {
    if (!canEdit || selectedIds.size === 0) return;
    const targets = filteredObjectives.filter((o) => selectedIds.has(o.id));
    const snapshot = targets.map((o) => ({ id: o.id, prevStatus: o.status }));

    targets.forEach((o) => updateObjectiveStatus(o.id, newStatus));
    setSelectedIds(new Set());

    showToast({
      message: `${targets.length} opération(s) passée(s) en « ${newStatus} »`,
      type: 'success',
      undoLabel: 'Annuler',
      onUndo: () => {
        snapshot.forEach(({ id, prevStatus }) => updateObjectiveStatus(id, prevStatus));
      }
    });
  };

  const handleExportCsv = (rowsToExport = filteredObjectives) => {
    const header = ['ID', 'Titre', 'Type', 'Site', 'Porteur', 'Statut', 'Priorité', 'Échéance'];
    const lines = [
      header.map(sanitizeCsvCell).join(','),
      ...rowsToExport.map((o) => {
        const site = memoSites.find((s) => s.id === o.siteId)?.name || '';
        const assignee = memoUsers.find((u) => u.id === o.assigneeId)?.name || '';
        return [
          o.id,
          o.title,
          o.type,
          site,
          assignee,
          o.status,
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
      {/* Cockpit Sticky Header */}
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Opérations</h1>
            <Badge variant="secondary" className="tabular-nums">
              {filteredObjectives.length}
            </Badge>
            <InfoTooltip
              title="Cockpit Opérations"
              definition="Tableau haute densité à colonnes épinglées (ID et Actions fixes) avec sélection multiple et édition en tiroir."
              howTo="Cliquez sur une ligne pour ouvrir son tiroir à droite sans perdre votre position, ou cochez plusieurs lignes pour des actions groupées."
              impact="Accélère le traitement quotidien tout en éliminant tout défilement horizontal global."
            />
          </div>
          <p className="mt-1 text-sm text-slate-400">Suivi structuré, filtres combinés et édition par tiroir latéral</p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => handleExportCsv()}>
            <Download className="h-4 w-4" aria-hidden="true" />
            CSV
          </Button>
          {canCreate && (
            <div data-tour="tasks-new">
              <Button onClick={() => setIsModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouvelle opération
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Unified Toolbar: Debounced Search, Filters, Column Selector & Removable Filter Badges */}
      <div data-tour="tasks-filters" className="liquid-glass shrink-0 space-y-3 rounded-2xl p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Local 300ms Debounced Search */}
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Rechercher titre, #ID, porteur…"
                aria-label="Filtrer les opérations"
                className="liquid-input h-10 w-full rounded-xl pl-9 pr-3 text-sm placeholder:text-slate-400"
              />
            </div>

            {/* Segmented Status Filter */}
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrer par site"
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="liquid-input h-10 cursor-pointer rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">Tous mes sites ({visibleSites.length})</option>
              {visibleSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par priorité"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="liquid-input h-10 cursor-pointer rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">Toutes priorités</option>
              <option value="Faible">Faible</option>
              <option value="Normale">Normale</option>
              <option value="Haute">Haute</option>
              <option value="Urgent">Urgent</option>
            </select>

            {/* Column Visibility Selector */}
            <div className="relative hidden md:block" ref={colsMenuRef}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsColsMenuOpen((p) => !p)}
                aria-expanded={isColsMenuOpen}
                className="h-10"
              >
                <Columns3 className="h-4 w-4" aria-hidden="true" />
                Colonnes
              </Button>

              {isColsMenuOpen && (
                <div className="liquid-glass-strong absolute right-0 z-30 mt-2 w-48 rounded-2xl p-2 animate-in fade-in zoom-in-95 duration-150">
                  <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Colonnes affichées
                  </p>
                  {OPTIONAL_COLUMNS.map((col) => (
                    <label
                      key={col.key}
                      className="flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-[var(--surface-subtle)]"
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
              )}
            </div>
          </div>
        </div>

        {/* Removable Active Filter Badges */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--surface-hairline)] pt-2.5">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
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
                setLocalSearch('');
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
                : 'Commencez par créer votre première opération industrielle.'}
            </p>
            <div className="mt-4 flex items-center gap-2.5">
              {activeFilterChips.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    resetTasksFilters();
                    setLocalSearch('');
                    setSearchQuery('');
                  }}
                >
                  Réinitialiser les filtres
                </Button>
              )}
              {canCreate && (
                <Button size="sm" onClick={() => setIsModalOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Nouvelle opération
                </Button>
              )}
            </div>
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
                      <span>Opération</span>
                    </div>
                  </th>
                  {visibleCols.site && <th className="px-4 py-3.5">Site</th>}
                  {visibleCols.assignee && <th className="px-4 py-3.5">Porteur</th>}
                  {visibleCols.status && <th className="px-4 py-3.5">Statut</th>}
                  {visibleCols.priority && <th className="px-4 py-3.5">Priorité</th>}
                  {visibleCols.progress && <th className="px-4 py-3.5">Avancement</th>}
                  {visibleCols.dueDate && <th className="px-4 py-3.5">Échéance</th>}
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
                  const isOverdue = new Date(objective.dueDate) < new Date() && objective.status !== 'Terminé';
                  const isSelected = selectedIds.has(objective.id);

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
                            <p className="truncate text-sm font-semibold text-slate-50 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                              {objective.title}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                              #{objective.id.slice(-6).toUpperCase()} · {objective.type}
                            </p>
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
                            aria-label={`Télécharger le rapport PDF de ${objective.title}`}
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

      {/* Floating Contextual Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div
          role="region"
          aria-label="Actions groupées"
          className="liquid-glass-strong fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-emerald-500/35 px-4 py-2.5 animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <span className="pr-2 text-xs font-semibold text-slate-50 tabular-nums">
            {selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}
          </span>
          <span className="h-5 w-px bg-[var(--surface-hairline-strong)]" />
          {canEdit && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => handleBulkStatus('En cours')}>
                <Play className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" /> En cours
              </Button>
              <Button type="button" size="sm" onClick={() => handleBulkStatus('Terminé')}>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Marquer atteint
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleExportCsv(filteredObjectives.filter((o) => selectedIds.has(o.id)))}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> CSV
          </Button>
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

      <NewTaskModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={handleCloseDetails} />
    </div>
  );
}
