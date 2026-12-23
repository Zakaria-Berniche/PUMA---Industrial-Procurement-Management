import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { DragDropContext, Droppable, type DragStart, type DropResult } from '@hello-pangea/dnd';
import { AlertTriangle, Lock, Plus, RotateCcw, Search, X } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { NewTaskModal } from '../components/NewTaskModal';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import { KanbanCard } from '../components/kanban/KanbanCard';
import { KanbanBoardSkeleton } from '../components/kanban/KanbanSkeleton';
import {
  KANBAN_COLUMNS,
  KANBAN_TYPE_OPTIONS,
  KANBAN_URGENCY_OPTIONS,
  canDropInKanbanColumn,
  getKanbanColumnLabel,
  isKanbanTransitionReversible,
  matchesKanbanTypeFilter,
  matchesKanbanUrgencyFilter,
  normalizeKanbanTypeFilter,
  normalizeKanbanUrgencyFilter,
  resolveKanbanColumnId,
  sortKanbanColumnCards,
  type KanbanColumnId
} from '../components/kanban/kanbanHelpers';
import { getObjectiveSteps, isOverdueObjective } from '../components/dashboard/dashboardHelpers';
import { canViewObjective } from '../lib/scope';
import { normalizeForSearch } from '../lib/textNormalization';
import type { Objective, ObjectiveStatus } from '../types';

export function Kanban() {
  const objectives = useStore((state) => state.objectives);
  const workflowTemplates = useStore((state) => state.workflowTemplates);
  const users = useStore((state) => state.users);
  const sites = useStore((state) => state.sites);
  const searchQuery = useStore((state) => state.searchQuery) || '';
  const setSearchQuery = useStore((state) => state.setSearchQuery);
  const currentUser = useStore((state) => state.currentUser);
  const hasPermission = useStore((state) => state.hasPermission);
  const getScope = useStore((state) => state.getScope);
  const privacyMode = useStore((state) => state.privacyMode);
  const isInitialDataLoading = useStore((state) => state.isInitialDataLoading);
  const kanbanFilters = useStore((state) => state.kanbanFilters);
  const setKanbanFilters = useStore((state) => state.setKanbanFilters);
  const resetKanbanFilters = useStore((state) => state.resetKanbanFilters);
  const updateObjectiveStatus = useStore((state) => state.updateObjectiveStatus);
  const resumeStepFromThirdParty = useStore((state) => state.resumeStepFromThirdParty);
  const setStepBlocking = useStore((state) => state.setStepBlocking);
  const showToast = useStore((state) => state.showToast);

  const memoObjectives = useMemo(() => objectives || [], [objectives]);
  const [columnOrderMap, setColumnOrderMap] = useState<Partial<Record<KanbanColumnId, string[]>>>({});
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [duplicateEditorSource, setDuplicateEditorSource] = useState<Objective | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [pendingClosureTask, setPendingClosureTask] = useState<Objective | null>(null);
  const [draggingTask, setDraggingTask] = useState<{
    id: string;
    title: string;
    status: ObjectiveStatus;
    sourceColumnId: KanbanColumnId;
  } | null>(null);
  const [hoveredBlockedColId, setHoveredBlockedColId] = useState<KanbanColumnId | null>(null);
  const [nowRefMs] = useState(() => Date.now());

  const attemptedBlockedColRef = useRef<{ id: KanbanColumnId; title: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Geometrically detect hover over locked prior columns during drag (resilient even under DnD pointer capture)
  useEffect(() => {
    if (!draggingTask) {
      document.body.classList.remove('kanban-cursor-forbidden');
      return;
    }

    const onMouseMove = (e: MouseEvent) => {
      if (typeof document.elementsFromPoint !== 'function') return;
      const stack = document.elementsFromPoint(e.clientX, e.clientY);
      const blockedEl = stack.find(
        (el) => el instanceof HTMLElement && el.dataset.dropBlocked === 'true'
      ) as HTMLElement | undefined;

      if (blockedEl) {
        const colId = blockedEl.dataset.columnId as KanbanColumnId | undefined;
        const colTitle = blockedEl.dataset.columnTitle || colId || '';
        if (colId) {
          attemptedBlockedColRef.current = { id: colId, title: colTitle };
          setHoveredBlockedColId(colId);
        }
      } else {
        attemptedBlockedColRef.current = null;
        setHoveredBlockedColId(null);
      }
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      document.body.classList.remove('kanban-cursor-forbidden');
    };
  }, [draggingTask]);

  useEffect(() => {
    document.body.classList.toggle('kanban-cursor-forbidden', hoveredBlockedColId !== null);
    return () => {
      document.body.classList.remove('kanban-cursor-forbidden');
    };
  }, [hoveredBlockedColId]);

  // '/' keyboard shortcut focuses Zone A search directly when no modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (selectedTaskId || isNewModalOpen || pendingClosureTask) return;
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
  }, [selectedTaskId, isNewModalOpen, pendingClosureTask]);

  const userScope = getScope(currentUser);
  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');

  const typeFilter = normalizeKanbanTypeFilter(kanbanFilters.scopeFilter);
  const urgencyFilter = normalizeKanbanUrgencyFilter(kanbanFilters.slaFilter);
  const { siteFilter, assigneeFilter, priorityFilter, tagFilter } = kanbanFilters;

  const deferredSearch = useDeferredValue(searchQuery);
  const isFilteringStale = searchQuery !== deferredSearch;

  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u])), [users]);
  const siteNameMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s.name.toLowerCase()])), [sites]);

  const hasActiveFilters =
    typeFilter !== 'all' ||
    urgencyFilter !== 'all' ||
    siteFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    priorityFilter !== 'all' ||
    tagFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const handleResetFiltersWithUndo = useCallback(() => {
    const prevFilters = { ...kanbanFilters };
    const prevQuery = searchQuery;
    resetKanbanFilters();
    setSearchQuery('');
    showToast({
      message: 'Filtres Kanban réinitialisés',
      type: 'info',
      durationMs: 6000,
      undoLabel: 'Annuler',
      onUndo: () => {
        setKanbanFilters(prevFilters);
        setSearchQuery(prevQuery);
      }
    });
  }, [kanbanFilters, searchQuery, resetKanbanFilters, setSearchQuery, showToast, setKanbanFilters]);

  const scopedObjectives = useMemo(
    () =>
      memoObjectives.filter(
        (t) =>
          t.type !== 'Consultation Fournisseur' &&
          t.status !== 'Annulé' &&
          canViewObjective(t, currentUser, userScope)
      ),
    [memoObjectives, currentUser, userScope]
  );

  const displayObjectives = useMemo(() => {
    const q = normalizeForSearch(deferredSearch);

    return scopedObjectives.filter((t) => {
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (tagFilter !== 'all' && !(t.tags || []).includes(tagFilter)) return false;

      if (!matchesKanbanTypeFilter(t, typeFilter, workflowTemplates)) return false;
      if (!matchesKanbanUrgencyFilter(t, urgencyFilter, nowRefMs)) return false;

      if (q) {
        const assigneeName = userMap.get(t.assigneeId)?.name || '';
        const siteName = siteNameMap.get(t.siteId) || '';
        const hay = normalizeForSearch(
          [
            t.title,
            t.id,
            t.internalReference || '',
            t.supplierName || '',
            t.department || '',
            t.type || '',
            t.description || '',
            ...(t.tags || []),
            assigneeName,
            siteName
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    scopedObjectives,
    siteFilter,
    assigneeFilter,
    priorityFilter,
    tagFilter,
    typeFilter,
    urgencyFilter,
    deferredSearch,
    workflowTemplates,
    userMap,
    siteNameMap,
    nowRefMs
  ]);

  const objectivesByColumn = useMemo(() => {
    const grouped: Record<KanbanColumnId, Objective[]> = {
      Nouveau: [],
      'En cours': [],
      Bloqué: [],
      'En validation': [],
      Terminé: []
    };

    for (const obj of displayObjectives) {
      const colId = resolveKanbanColumnId(obj, nowRefMs);
      if (colId) grouped[colId].push(obj);
    }

    for (const col of KANBAN_COLUMNS) {
      const sorted = sortKanbanColumnCards(grouped[col.id], nowRefMs);
      const customIds = columnOrderMap[col.id];
      if (customIds && customIds.length > 0) {
        const orderIndex = new Map(customIds.map((id, idx) => [id, idx]));
        grouped[col.id] = [...sorted].sort((a, b) => {
          const idxA = orderIndex.get(a.id);
          const idxB = orderIndex.get(b.id);
          if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
          if (idxA !== undefined) return -1;
          if (idxB !== undefined) return 1;
          return 0;
        });
      } else {
        grouped[col.id] = sorted;
      }
    }

    return grouped;
  }, [displayObjectives, nowRefMs, columnOrderMap]);

  const handleSelectCard = useCallback((id: string) => {
    setSelectedTaskId(id);
  }, []);

  const onDragStart = useCallback(
    (start: DragStart) => {
      attemptedBlockedColRef.current = null;
      setHoveredBlockedColId(null);
      const task = memoObjectives.find((o) => o.id === start.draggableId);
      const sourceCol = start.source.droppableId as KanbanColumnId;
      if (task) {
        setDraggingTask({
          id: task.id,
          title: task.title,
          status: task.status,
          sourceColumnId: sourceCol
        });
      }
    },
    [memoObjectives]
  );

  const onDragEnd = useCallback(
    async (result: DropResult) => {
      const activeDrag = draggingTask;
      const attemptedBlocked = attemptedBlockedColRef.current;
      attemptedBlockedColRef.current = null;
      setDraggingTask(null);
      setHoveredBlockedColId(null);

      if (!canEdit) return;
      const { destination, source, draggableId } = result;

      // User released a launched card while hovering over a locked prior column
      if (!destination) {
        if (attemptedBlocked && activeDrag) {
          showToast({
            message: `Retour arrière bloqué : « ${activeDrag.title} » est déjà engagé et ne peut pas revenir vers « ${attemptedBlocked.title} ».`,
            type: 'warning',
            durationMs: 4500
          });
        }
        return;
      }

      if (destination.droppableId === source.droppableId && destination.index === source.index) {
        return;
      }

      const sourceColumnId = source.droppableId as KanbanColumnId;
      const targetColumnId = destination.droppableId as KanbanColumnId;
      const targetTask = memoObjectives.find((o) => o.id === draggableId);
      if (!targetTask) return;

      // Pure visual reorder within the same column (no status mutation)
      if (targetColumnId === sourceColumnId) {
        const currentIds = (objectivesByColumn[sourceColumnId] || []).map((o) => o.id);
        const fromIdx = currentIds.indexOf(draggableId);
        if (fromIdx === -1) return;
        const nextIds = Array.from(currentIds);
        nextIds.splice(fromIdx, 1);
        nextIds.splice(destination.index, 0, draggableId);
        setColumnOrderMap((prev) => ({ ...prev, [sourceColumnId]: nextIds }));
        return;
      }

      // Strict anti-backward workflow integrity check
      const dropCheck = canDropInKanbanColumn(targetTask.status, targetColumnId);
      if (!dropCheck.allowed) {
        showToast({
          message:
            dropCheck.error ||
            `Action impossible : un dossier déjà lancé ne peut pas reculer vers « ${getKanbanColumnLabel(targetColumnId)} ».`,
          type: 'error',
          durationMs: 5500
        });
        return;
      }

      // Guard irreversible final closure with explicit ConfirmDialog
      if (targetColumnId === 'Terminé') {
        setPendingClosureTask(targetTask);
        return;
      }

      const previousStatus = targetTask.status;

      // Resuming a card from "Attente tiers / Bloqué" back into active "En cours"
      if (sourceColumnId === 'Bloqué' && targetColumnId === 'En cours') {
        const steps = getObjectiveSteps(targetTask);
        const pausedSteps = steps.filter((s) => s.status === 'En attente tiers');
        const blockedSteps = steps.filter((s) => s.status === 'Bloqué');

        for (const ps of pausedSteps) {
          await resumeStepFromThirdParty(targetTask.id, ps.id);
        }
        for (const bs of blockedSteps) {
          await setStepBlocking(targetTask.id, bs.id, null);
        }

        if (previousStatus !== 'En cours') {
          const ok = await updateObjectiveStatus(targetTask.id, 'En cours');
          if (!ok) return;
        }

        const allowUndo =
          pausedSteps.length === 0 &&
          blockedSteps.length === 0 &&
          isKanbanTransitionReversible(previousStatus, 'En cours');

        showToast({
          message: `« ${targetTask.title} » repris en cours`,
          type: 'success',
          durationMs: allowUndo ? 6000 : 4500,
          ...(allowUndo
            ? {
                undoLabel: 'Annuler',
                onUndo: () => {
                  void updateObjectiveStatus(targetTask.id, previousStatus);
                }
              }
            : {})
        });
        return;
      }

      // Optimistic column transition via Zustand store (with automatic server rollback on failure)
      const ok = await updateObjectiveStatus(draggableId, targetColumnId);
      if (!ok) return;

      const reversible = isKanbanTransitionReversible(previousStatus, targetColumnId);
      const destLabel = getKanbanColumnLabel(targetColumnId);

      showToast({
        message:
          targetColumnId === 'Bloqué'
            ? `« ${targetTask.title} » placé en « ${destLabel} »`
            : `« ${targetTask.title} » avancé vers « ${destLabel} »`,
        type: targetColumnId === 'Bloqué' ? 'info' : 'success',
        durationMs: reversible ? 6000 : 4500,
        ...(reversible
          ? {
              undoLabel: 'Annuler',
              onUndo: () => {
                void updateObjectiveStatus(draggableId, previousStatus);
              }
            }
          : {})
      });
    },
    [
      draggingTask,
      canEdit,
      memoObjectives,
      objectivesByColumn,
      showToast,
      resumeStepFromThirdParty,
      setStepBlocking,
      updateObjectiveStatus
    ]
  );

  const handleConfirmDragClosure = useCallback(async () => {
    if (!pendingClosureTask) return;
    const ok = await updateObjectiveStatus(pendingClosureTask.id, 'Terminé');
    if (ok) {
      showToast({
        message: `« ${pendingClosureTask.title} » clôturé et verrouillé définitivement`,
        type: 'success',
        durationMs: 5000
      });
    }
    setPendingClosureTask(null);
  }, [pendingClosureTask, updateObjectiveStatus, showToast]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-150 lg:overflow-hidden">
      {/* =====================================================================
          ZONE A — Compact Single-Line Command Bar (~52px)
         ===================================================================== */}
      <section
        aria-label="Barre de commande Kanban"
        data-tour="kanban-header"
        className="liquid-glass flex shrink-0 flex-wrap items-center gap-1.5 rounded-2xl px-2.5 py-2 lg:h-[52px] lg:flex-nowrap lg:py-0 2xl:gap-2 2xl:px-3"
      >
        {/* Instant Search with '/' keyboard shortcut */}
        <div className="relative min-w-[148px] flex-1 sm:w-[156px] sm:flex-none xl:w-[158px] 2xl:w-[244px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher une opération…"
            aria-label="Rechercher une opération par titre, référence ou responsable"
            className="liquid-input h-8.5 w-full rounded-xl pl-8 pr-8 text-xs text-slate-50 placeholder:text-slate-400"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Effacer la recherche"
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : (
            <kbd
              title="Appuyez sur / pour filtrer rapidement le Kanban"
              className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 select-none rounded border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
            >
              /
            </kbd>
          )}
        </div>

        <span className="hidden h-5 w-px shrink-0 bg-[var(--surface-hairline-strong)] lg:block" aria-hidden="true" />

        {/* Inline Quick Filter Pills: Flow Type + Urgency / State */}
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar 2xl:gap-2">
          <div
            role="group"
            aria-label="Filtrer par type de flux"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            {KANBAN_TYPE_OPTIONS.map((opt) => {
              const active = typeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setKanbanFilters({
                      scopeFilter: opt.id,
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

          <div
            role="group"
            aria-label="Filtrer par urgence et état"
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
          >
            {KANBAN_URGENCY_OPTIONS.map((opt) => {
              const active = urgencyFilter === opt.id;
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
                  onClick={() => setKanbanFilters({ slaFilter: opt.id })}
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

        {/* Right: Discreet Reset (only when filters active) + Single Primary CTA */}
        <div className="flex shrink-0 items-center gap-1.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFiltersWithUndo}
              aria-label="Réinitialiser les filtres Kanban"
              title="Réinitialiser tous les filtres"
              className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-300 transition-colors hover:bg-[var(--surface-subtle-hover)] hover:text-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {canCreate && (
            <Button
              type="button"
              size="sm"
              className="h-8.5 min-h-[34px] shrink-0 px-2.5 text-[11px] font-semibold 2xl:px-3 2xl:text-xs"
              onClick={() => setIsNewModalOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nouvelle opération
            </Button>
          )}
        </div>
      </section>

      {/* =====================================================================
          ZONE B — Full-Height 5-Column Kanban Board (flex-1 min-h-0)
          Independent vertical scrollbars inside each column; 0 global page scroll
         ===================================================================== */}
      <section
        aria-label="Plateau Kanban"
        data-tour="kanban-board"
        className={`min-h-0 flex-1 overflow-x-auto overflow-y-hidden transition-opacity duration-150 ${
          isFilteringStale ? 'opacity-75' : 'opacity-100'
        }`}
      >
        {isInitialDataLoading && scopedObjectives.length === 0 ? (
          <KanbanBoardSkeleton />
        ) : (
          <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
            <div className="grid h-full min-h-0 w-full min-w-[960px] grid-cols-5 gap-2.5">
              {KANBAN_COLUMNS.map((column) => {
                const columnTasks = objectivesByColumn[column.id] || [];
                const overdueInColumn =
                  column.id === 'Terminé'
                    ? 0
                    : columnTasks.filter((t) => isOverdueObjective(t, nowRefMs)).length;

                const dropEvaluation = draggingTask
                  ? canDropInKanbanColumn(draggingTask.status, column.id)
                  : { allowed: true, isLateralResume: false };
                const isBackwardDropBlocked = Boolean(draggingTask) && !dropEvaluation.allowed;
                const isHoveredBlocked = isBackwardDropBlocked && hoveredBlockedColId === column.id;
                const isValidForwardTarget =
                  Boolean(draggingTask) &&
                  dropEvaluation.allowed &&
                  draggingTask?.sourceColumnId !== column.id;

                const isLateralResumeTarget =
                  Boolean(draggingTask) &&
                  dropEvaluation.allowed &&
                  draggingTask?.sourceColumnId === 'Bloqué' &&
                  column.id === 'En cours';

                return (
                  <div
                    key={column.id}
                    data-testid={`kanban-column-${column.id}`}
                    data-column-id={column.id}
                    data-column-title={column.title}
                    data-drop-blocked={isBackwardDropBlocked ? 'true' : 'false'}
                    onPointerEnter={() => {
                      if (isBackwardDropBlocked) {
                        attemptedBlockedColRef.current = { id: column.id, title: column.title };
                        setHoveredBlockedColId(column.id);
                      }
                    }}
                    onPointerLeave={() => {
                      if (attemptedBlockedColRef.current?.id === column.id) {
                        attemptedBlockedColRef.current = null;
                      }
                      if (hoveredBlockedColId === column.id) {
                        setHoveredBlockedColId(null);
                      }
                    }}
                    className={`kanban-column-surface flex min-h-0 flex-col overflow-hidden rounded-2xl border-t-2 transition-[opacity,border-color,background-color] duration-150 ${
                      column.accentTopClass
                    } ${
                      isBackwardDropBlocked
                        ? isHoveredBlocked
                          ? 'cursor-not-allowed bg-red-500/[0.08] opacity-80 ring-2 ring-inset ring-red-500/45'
                          : 'cursor-not-allowed bg-slate-500/12 opacity-65'
                        : ''
                    }`}
                  >
                    {/* Sticky Column Header */}
                    <header className="sticky top-0 z-10 shrink-0 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-3 py-2.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${column.dotColor}`} aria-hidden="true" />
                          <h2
                            title={column.title}
                            className="truncate text-xs font-semibold tracking-tight text-[var(--foreground)]"
                          >
                            {column.title}
                          </h2>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {overdueInColumn > 0 && (
                            <span
                              title={`${overdueInColumn} dossier${overdueInColumn > 1 ? 's' : ''} en retard SLA dans cette colonne`}
                              className="inline-flex items-center gap-0.5 rounded-full border border-red-500/25 bg-red-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 tabular-nums"
                            >
                              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                              {overdueInColumn}
                            </span>
                          )}
                          <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-300 tabular-nums">
                            {columnTasks.length}
                          </span>
                        </div>
                      </div>

                      {isBackwardDropBlocked && (
                        <div className="mt-1.5 flex items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/[0.07] px-2 py-0.5 text-[10px] font-semibold text-red-700">
                          <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Retour arrière interdit</span>
                        </div>
                      )}

                      {isLateralResumeTarget && isValidForwardTarget && (
                        <div className="mt-1.5 flex items-center gap-1 rounded-lg border border-blue-500/25 bg-blue-500/[0.08] px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          <span className="truncate">Déposer ici pour reprendre le flux</span>
                        </div>
                      )}
                    </header>

                    {/* Independently Scrollable Column Body */}
                    <Droppable droppableId={column.id} isDropDisabled={isBackwardDropBlocked}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2 transition-colors custom-scrollbar ${
                            isBackwardDropBlocked
                              ? 'cursor-not-allowed bg-slate-500/[0.08]'
                              : snapshot.isDraggingOver
                                ? 'bg-emerald-500/[0.08] ring-2 ring-inset ring-emerald-500/35'
                                : isValidForwardTarget
                                  ? 'bg-emerald-500/[0.025]'
                                  : ''
                          }`}
                        >
                          {columnTasks.length === 0 && !snapshot.isDraggingOver && (
                            <div className="flex h-20 items-center justify-center rounded-xl border border-dashed border-[var(--surface-hairline)] px-3 text-center text-[11px] text-slate-400">
                              {isBackwardDropBlocked ? 'Retour arrière impossible' : 'Aucune opération'}
                            </div>
                          )}

                          {columnTasks.map((objective, index) => (
                            <KanbanCard
                              key={objective.id}
                              objective={objective}
                              index={index}
                              assignee={userMap.get(objective.assigneeId)}
                              workflowTemplates={workflowTemplates}
                              canEdit={canEdit}
                              privacyMode={privacyMode}
                              nowMs={nowRefMs}
                              onSelect={handleSelectCard}
                            />
                          ))}
                          {provided.placeholder}
                        </div>
                      )}
                    </Droppable>
                  </div>
                );
              })}
            </div>
          </DragDropContext>
        )}
      </section>

      {/* =====================================================================
          ZONE C — XL Full-Screen Modals (Zero Drawers, Zero Context Loss)
         ===================================================================== */}
      <NewTaskModal
        isOpen={isNewModalOpen}
        initialDuplicateSource={duplicateEditorSource}
        onClose={() => {
          setIsNewModalOpen(false);
          setDuplicateEditorSource(null);
        }}
      />

      <OperationDetailsModal
        taskId={selectedTaskId}
        isOpen={!!selectedTaskId}
        onClose={() => setSelectedTaskId(null)}
        onSelectTask={(id) => setSelectedTaskId(id)}
        onDuplicateInEditor={(src) => {
          setDuplicateEditorSource(src);
          setIsNewModalOpen(true);
        }}
      />

      {/* Explicit Confirmation exclusively for irreversible Drag-to-Close */}
      <ConfirmDialog
        isOpen={!!pendingClosureTask}
        onClose={() => setPendingClosureTask(null)}
        onConfirm={handleConfirmDragClosure}
        title="Terminer cette opération ?"
        description={
          pendingClosureTask
            ? `« ${pendingClosureTask.title} » passera en Terminé et ne pourra plus être modifiée.`
            : ''
        }
        variant="default"
        requireCheckboxLabel="Je confirme vouloir terminer cette opération."
        confirmLabel="Terminer"
      />
    </div>
  );
}
