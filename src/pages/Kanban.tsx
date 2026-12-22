import React, { useMemo, useState } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult, DragStart } from '@hello-pangea/dnd';
import { useStore } from '../store/useStore';
import { ObjectiveStatus, Objective } from '../types';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Drawer } from '../components/ui/Drawer';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import {
  Calendar as CalendarIcon,
  Plus,
  EyeOff,
  Eye,
  X,
  SlidersHorizontal,
  Lock,
  PauseCircle,
  Clock,
  AlertTriangle
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import {
  canTransitionObjectiveStatus,
  isObjectiveLaunched,
  isObjectiveLockedTerminal
} from '../lib/workflowStateMachine';
import { evaluateObjectiveSla, resolveObjectiveScope } from '../lib/slaUtils';
import { InfoTooltip } from '../components/ui/InfoTooltip';

const COLUMNS: { id: ObjectiveStatus; title: string; dotColor: string; barColor: string; wipSoftLimit: number }[] = [
  { id: 'Nouveau', title: 'Nouveau', dotColor: 'bg-slate-400', barColor: 'bg-slate-400', wipSoftLimit: 8 },
  { id: 'En cours', title: 'En cours', dotColor: 'bg-blue-500', barColor: 'bg-blue-500', wipSoftLimit: 6 },
  { id: 'En validation', title: 'Validation', dotColor: 'bg-amber-500', barColor: 'bg-amber-500', wipSoftLimit: 5 },
  { id: 'Terminé', title: 'Atteint', dotColor: 'bg-emerald-500', barColor: 'bg-emerald-500', wipSoftLimit: 12 }
];

function snapPct(v: number): number {
  return Math.round(Math.max(0, Math.min(100, v)) / 5) * 5;
}

/**
 * Maps operational statuses onto the 4 visual Kanban columns so that
 * `Bloqué` and `En retard` operations (rank 1) remain prominently visible
 * in the `En cours` column instead of disappearing from the board.
 */
function resolveKanbanColumnId(status: ObjectiveStatus): ObjectiveStatus | null {
  if (status === 'Annulé') return null;
  if (status === 'Bloqué' || status === 'En retard') return 'En cours';
  return status;
}

export function Kanban() {
  const {
    objectives,
    workflowTemplates,
    updateObjectiveStatus,
    users,
    sites,
    searchQuery,
    currentUser,
    hasPermission,
    getScope,
    kanbanFilters,
    setKanbanFilters,
    resetKanbanFilters,
    showToast
  } = useStore();

  const [localObjectives, setLocalObjectives] = useState<Objective[]>(objectives || []);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isFiltersDrawerOpen, setIsFiltersDrawerOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [draggingStatus, setDraggingStatus] = useState<ObjectiveStatus | null>(null);

  const userScope = getScope(currentUser);
  const visibleSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);

  const { siteFilter, assigneeFilter, priorityFilter, tagFilter, scopeFilter = 'all', hideEmptyColumns } = kanbanFilters;
  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');

  React.useEffect(() => {
    setLocalObjectives(objectives || []);
  }, [objectives]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    (localObjectives || []).forEach((o) => {
      (o.tags || []).forEach((t) => tagSet.add(t));
    });
    return Array.from(tagSet).sort();
  }, [localObjectives]);

  const onDragStart = (start: DragStart) => {
    const task = localObjectives.find((o) => o.id === start.draggableId);
    setDraggingStatus(task ? task.status : (start.source.droppableId as ObjectiveStatus));
  };

  const onDragEnd = async (result: DropResult) => {
    setDraggingStatus(null);
    if (!canEdit) return;
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    const newStatus = destination.droppableId as ObjectiveStatus;
    const targetIndex = localObjectives.findIndex((o) => o.id === draggableId);
    if (targetIndex === -1) return;

    const targetTask = localObjectives[targetIndex];
    const transition = canTransitionObjectiveStatus(targetTask.status, newStatus);
    if (!transition.allowed) {
      showToast({
        message: transition.error || 'Action impossible : une tâche lancée ne peut pas revenir à un état antérieur.',
        type: 'error',
        durationMs: 6000
      });
      return;
    }

    const previousSnapshot = localObjectives;
    const nextObjectives = Array.from(localObjectives);
    const moved = { ...targetTask, status: newStatus };
    nextObjectives.splice(targetIndex, 1);
    nextObjectives.splice(destination.index, 0, moved);
    setLocalObjectives(nextObjectives);

    const ok = await updateObjectiveStatus(draggableId, newStatus);
    if (!ok) {
      setLocalObjectives(previousSnapshot);
      return;
    }

    if (newStatus !== targetTask.status) {
      showToast({
        message: `« ${targetTask.title} » avancé vers « ${newStatus} »`,
        type: 'success'
      });
    }
  };

  const getPriorityVariant = (priority: string): 'destructive' | 'warning' | 'secondary' | 'outline' => {
    switch (priority) {
      case 'Urgent':
        return 'destructive';
      case 'Haute':
        return 'warning';
      case 'Normale':
        return 'secondary';
      default:
        return 'outline';
    }
  };

  const displayObjectives = useMemo(() => {
    return (localObjectives || []).filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (t.status === 'Annulé') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (tagFilter !== 'all' && !(t.tags || []).includes(tagFilter)) return false;
      if (scopeFilter !== 'all' && resolveObjectiveScope(t, workflowTemplates) !== scopeFilter) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const site = (sites || []).find((s) => s.id === t.siteId);
        const assignee = (users || []).find((u) => u.id === t.assigneeId);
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
  }, [
    localObjectives,
    workflowTemplates,
    siteFilter,
    assigneeFilter,
    priorityFilter,
    tagFilter,
    scopeFilter,
    searchQuery,
    sites,
    users,
    currentUser,
    userScope
  ]);

  const objectivesByColumn = useMemo(() => {
    return COLUMNS.reduce(
      (acc, col) => {
        const items = displayObjectives.filter((t) => resolveKanbanColumnId(t.status) === col.id);
        // Surface Bloqué & En retard operations at the top of the En cours column
        if (col.id === 'En cours') {
          items.sort((a, b) => {
            const aUrg = a.status === 'Bloqué' || a.status === 'En retard' ? 0 : 1;
            const bUrg = b.status === 'Bloqué' || b.status === 'En retard' ? 0 : 1;
            return aUrg - bUrg;
          });
        }
        acc[col.id] = items;
        return acc;
      },
      {} as Record<string, Objective[]>
    );
  }, [displayObjectives]);

  const visibleColumns = hideEmptyColumns
    ? COLUMNS.filter((c) => (objectivesByColumn[c.id] || []).length > 0)
    : COLUMNS;

  const activeFilterChips: Array<{ id: string; label: string; onRemove: () => void }> = [];
  if (scopeFilter !== 'all') {
    activeFilterChips.push({
      id: 'scope',
      label: `Périmètre : ${scopeFilter}`,
      onRemove: () => setKanbanFilters({ scopeFilter: 'all' })
    });
  }
  if (siteFilter !== 'all') {
    const sName = visibleSites.find((s) => s.id === siteFilter)?.name || siteFilter;
    activeFilterChips.push({
      id: 'site',
      label: `Site : ${sName}`,
      onRemove: () => setKanbanFilters({ siteFilter: 'all' })
    });
  }
  if (assigneeFilter !== 'all') {
    const uName = users.find((u) => u.id === assigneeFilter)?.name || assigneeFilter;
    activeFilterChips.push({
      id: 'assignee',
      label: `Porteur : ${uName}`,
      onRemove: () => setKanbanFilters({ assigneeFilter: 'all' })
    });
  }
  if (priorityFilter !== 'all') {
    activeFilterChips.push({
      id: 'priority',
      label: `Priorité : ${priorityFilter}`,
      onRemove: () => setKanbanFilters({ priorityFilter: 'all' })
    });
  }
  if (tagFilter !== 'all') {
    activeFilterChips.push({
      id: 'tag',
      label: `Tag : #${tagFilter}`,
      onRemove: () => setKanbanFilters({ tagFilter: 'all' })
    });
  }
  if (hideEmptyColumns) {
    activeFilterChips.push({
      id: 'empty',
      label: 'Colonnes vides masquées',
      onRemove: () => setKanbanFilters({ hideEmptyColumns: false })
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-in fade-in duration-200">
      {/* Header: Single Primary CTA + Drawer Filters Trigger */}
      <div
        data-tour="kanban-header"
        className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h1 className="flex items-center text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
            Flux Kanban
            <InfoTooltip
              title="Pilotage visuel Kanban à sens unique"
              definition="Colonnes pleine largeur avec suivi SLA temps réel et mise en avant des dossiers bloqués, en retard ou en attente tiers."
              howTo="Glissez une carte vers une colonne suivante pour faire progresser son statut. Cliquez sur une carte pour ouvrir son tiroir détaillé."
              impact="Garantit l'intégrité du workflow : aucun retour en arrière possible une fois l'opération engagée."
            />
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Workflow à sens unique verrouillé · {displayObjectives.length} opération(s) affichée(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsFiltersDrawerOpen(true)}
            className="h-10"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filtres
            {activeFilterChips.length > 0 && (
              <Badge variant="success" className="ml-1 px-1.5 py-0 text-[10px] tabular-nums">
                {activeFilterChips.length}
              </Badge>
            )}
          </Button>

          {canCreate && (
            <Button type="button" onClick={() => setIsNewModalOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouvelle opération
            </Button>
          )}
        </div>
      </div>

      {/* Compact Active Filter Chips */}
      {activeFilterChips.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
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
            onClick={resetKanbanFilters}
            className="cursor-pointer text-xs font-medium text-slate-400 hover:text-red-500"
          >
            Réinitialiser
          </button>
        </div>
      )}

      {/* Full-Width Equal-Height Independent-Scroll Columns */}
      <div data-tour="kanban-board" className="min-h-0 flex-1">
        {visibleColumns.length === 0 ? (
          <div className="liquid-glass flex h-full flex-col items-center justify-center rounded-2xl p-10 text-center">
            <p className="text-sm font-semibold text-slate-100">Aucune colonne avec des opérations correspondantes</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={resetKanbanFilters}>
              Afficher toutes les colonnes
            </Button>
          </div>
        ) : (
          <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
            <div
              className={`grid h-full min-h-[460px] grid-cols-1 gap-4 md:grid-cols-2 ${
                visibleColumns.length === 4
                  ? 'xl:grid-cols-4'
                  : visibleColumns.length === 3
                    ? 'xl:grid-cols-3'
                    : visibleColumns.length === 2
                      ? 'xl:grid-cols-2'
                      : 'xl:grid-cols-1'
              }`}
            >
              {visibleColumns.map((column) => {
                const columnTasks = objectivesByColumn[column.id] || [];
                const loadPct = snapPct((columnTasks.length / column.wipSoftLimit) * 100);
                const isOverloaded = column.id !== 'Terminé' && columnTasks.length > column.wipSoftLimit;
                const isBackwardDropBlocked =
                  draggingStatus !== null && !canTransitionObjectiveStatus(draggingStatus, column.id).allowed;
                const blockedOrOverdueCount =
                  column.id === 'En cours'
                    ? columnTasks.filter((t) => t.status === 'Bloqué' || t.status === 'En retard').length
                    : 0;

                return (
                  <div
                    key={column.id}
                    className={`liquid-glass flex min-h-0 flex-col overflow-hidden rounded-2xl transition-opacity ${
                      isBackwardDropBlocked ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="shrink-0 border-b border-[var(--surface-hairline)] px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full ${column.dotColor}`} aria-hidden="true" />
                          <h2 className="text-sm font-semibold text-slate-50">{column.title}</h2>
                          <Badge variant={isOverloaded ? 'destructive' : 'secondary'} className="tabular-nums">
                            {columnTasks.length}
                          </Badge>
                          {blockedOrOverdueCount > 0 && (
                            <Badge variant="destructive" className="gap-1 text-[10px] tabular-nums">
                              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                              {blockedOrOverdueCount} alerte{blockedOrOverdueCount > 1 ? 's' : ''}
                            </Badge>
                          )}
                        </div>

                        {isBackwardDropBlocked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Retour verrouillé
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isOverloaded ? 'bg-red-500' : column.barColor
                          } w-p-${loadPct}`}
                        />
                      </div>
                    </div>

                    <Droppable droppableId={column.id} isDropDisabled={isBackwardDropBlocked}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`flex-1 space-y-2.5 overflow-y-auto p-3 transition-colors custom-scrollbar ${
                            isBackwardDropBlocked
                              ? 'bg-slate-200/35'
                              : snapshot.isDraggingOver
                                ? 'bg-emerald-500/[0.08] ring-2 ring-inset ring-emerald-500/35'
                                : ''
                          }`}
                        >
                          {columnTasks.length === 0 && (
                            <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[var(--surface-hairline)] text-xs text-slate-400">
                              {isBackwardDropBlocked ? 'Retour arrière impossible' : 'Déposer une opération ici'}
                            </div>
                          )}

                          {columnTasks.map((objective, index) => {
                            const assignee = users.find((u) => u.id === objective.assigneeId);
                            const isOverdue =
                              new Date(objective.dueDate) < new Date() && objective.status !== 'Terminé';
                            const isLaunched = isObjectiveLaunched(objective.status);
                            const isTerminal = isObjectiveLockedTerminal(objective.status);
                            const isAlertStatus = objective.status === 'Bloqué' || objective.status === 'En retard';
                            const scope = resolveObjectiveScope(objective, workflowTemplates);
                            const sla = evaluateObjectiveSla(objective);
                            const allSteps =
                              objective.blocks && objective.blocks.length > 0
                                ? objective.blocks.flatMap((b) => b.tasks || [])
                                : objective.workflow || [];
                            const doneSteps = allSteps.filter((s) => s.status === 'Validé').length;

                            const slaBadgeCls =
                              sla.level === 'paused'
                                ? 'bg-blue-500/12 text-blue-700'
                                : sla.level === 'red'
                                  ? 'bg-red-500/14 text-red-700'
                                  : sla.level === 'orange'
                                    ? 'bg-amber-500/15 text-amber-700'
                                    : 'bg-emerald-500/12 text-emerald-700';

                            return (
                              <Draggable
                                key={objective.id}
                                draggableId={objective.id}
                                index={index}
                                isDragDisabled={!canEdit || isTerminal}
                              >
                                {(dragProvided, dragSnapshot) => (
                                  <div
                                    ref={dragProvided.innerRef}
                                    {...dragProvided.draggableProps}
                                    {...dragProvided.dragHandleProps}
                                    onClick={() => setSelectedTaskId(objective.id)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSelectedTaskId(objective.id);
                                      }
                                    }}
                                    className={`liquid-surface group cursor-pointer rounded-xl p-3.5 transition-all hover:border-emerald-500/35 ${
                                      isAlertStatus ? 'border-red-500/45 bg-red-500/[0.04]' : ''
                                    } ${
                                      dragSnapshot.isDragging
                                        ? 'liquid-glass-strong scale-[1.02] ring-2 ring-emerald-500/45 shadow-xl'
                                        : ''
                                    }`}
                                  >
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono text-[11px] text-slate-400">
                                          #{objective.id.slice(-6).toUpperCase()}
                                        </span>
                                        <span
                                          className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                                            scope === 'COMEX'
                                              ? 'bg-blue-500/12 text-blue-700'
                                              : scope === 'TRANSVERSAL'
                                                ? 'bg-amber-500/14 text-amber-700'
                                                : 'bg-emerald-500/10 text-emerald-700'
                                          }`}
                                        >
                                          {scope === 'ACHATS LOCAUX' ? 'Local' : scope === 'COMEX' ? 'COMEX' : 'Transv.'}
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-1">
                                        {isAlertStatus && (
                                          <Badge variant="destructive" className="text-[10px]">
                                            {objective.status}
                                          </Badge>
                                        )}
                                        {isLaunched && !isAlertStatus && (
                                          <span
                                            title={
                                              isTerminal
                                                ? 'Opération clôturée et verrouillée définitivement'
                                                : 'Opération engagée : retour arrière verrouillé'
                                            }
                                            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                                              isTerminal
                                                ? 'bg-emerald-500/12 text-emerald-700'
                                                : 'bg-blue-500/10 text-blue-700'
                                            }`}
                                          >
                                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                          </span>
                                        )}
                                        <Badge variant={getPriorityVariant(objective.priority)} className="text-[10px]">
                                          {objective.priority}
                                        </Badge>
                                      </div>
                                    </div>

                                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-50 transition-colors group-hover:text-emerald-600">
                                      {objective.title}
                                    </h3>

                                    {/* Live SLA + Step Progress Pill */}
                                    {!isTerminal && (
                                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px] tabular-nums">
                                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${slaBadgeCls}`}>
                                          {sla.level === 'paused' ? (
                                            <PauseCircle className="h-3 w-3" aria-hidden="true" />
                                          ) : (
                                            <Clock className="h-3 w-3" aria-hidden="true" />
                                          )}
                                          {sla.label}
                                        </span>
                                        {allSteps.length > 0 && (
                                          <span className="font-medium text-slate-400">
                                            {doneSteps}/{allSteps.length} unités
                                          </span>
                                        )}
                                      </div>
                                    )}

                                    <div className="mt-3 flex items-center justify-between border-t border-[var(--surface-hairline)] pt-2.5">
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-xs tabular-nums ${
                                          isOverdue ? 'font-semibold text-red-500' : 'text-slate-400'
                                        }`}
                                      >
                                        <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                        {format(new Date(objective.dueDate), 'dd MMM', { locale: fr })}
                                      </span>

                                      <Avatar
                                        className="h-6 w-6 border border-[var(--surface-hairline-strong)]"
                                        title={assignee?.name || 'Non assigné'}
                                      >
                                        <AvatarImage src={assignee?.avatar} />
                                        <AvatarFallback className="text-[10px]">
                                          {assignee?.name?.charAt(0) || '?'}
                                        </AvatarFallback>
                                      </Avatar>
                                    </div>
                                  </div>
                                )}
                              </Draggable>
                            );
                          })}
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
      </div>

      {/* Filters Slide-Over Drawer */}
      <Drawer
        isOpen={isFiltersDrawerOpen}
        onClose={() => setIsFiltersDrawerOpen(false)}
        size="md"
        headerLeft={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title="Filtres & affichage Kanban"
        subtitle="Affinez par périmètre, site, porteur ou priorité sans compresser les colonnes"
        bodyClassName="p-6 space-y-5"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={resetKanbanFilters}>
              Réinitialiser
            </Button>
            <Button type="button" size="sm" onClick={() => setIsFiltersDrawerOpen(false)}>
              Appliquer
            </Button>
          </div>
        }
      >
        <div className="space-y-1.5">
          <label htmlFor="kanban-filter-scope" className="text-xs font-semibold text-slate-300">
            Périmètre métier
          </label>
          <select
            id="kanban-filter-scope"
            value={scopeFilter}
            onChange={(e) => setKanbanFilters({ scopeFilter: e.target.value })}
            className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
          >
            <option value="all">Tous périmètres</option>
            <option value="ACHATS LOCAUX">Achats Locaux</option>
            <option value="COMEX">COMEX (Import / Export)</option>
            <option value="TRANSVERSAL">Transversal (KYC / Litiges)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="kanban-filter-site" className="text-xs font-semibold text-slate-300">
            Site d’exploitation
          </label>
          <select
            id="kanban-filter-site"
            value={siteFilter}
            onChange={(e) => setKanbanFilters({ siteFilter: e.target.value })}
            className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
          >
            <option value="all">Tous sites ({visibleSites.length})</option>
            {visibleSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="kanban-filter-assignee" className="text-xs font-semibold text-slate-300">
            Responsable / porteur
          </label>
          <select
            id="kanban-filter-assignee"
            value={assigneeFilter}
            onChange={(e) => setKanbanFilters({ assigneeFilter: e.target.value })}
            className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
          >
            <option value="all">Tous responsables</option>
            {(users || []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="kanban-filter-priority" className="text-xs font-semibold text-slate-300">
            Priorité
          </label>
          <select
            id="kanban-filter-priority"
            value={priorityFilter}
            onChange={(e) => setKanbanFilters({ priorityFilter: e.target.value })}
            className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
          >
            <option value="all">Toutes priorités</option>
            <option value="Urgent">Urgent</option>
            <option value="Haute">Haute</option>
            <option value="Normale">Normale</option>
            <option value="Faible">Faible</option>
          </select>
        </div>

        {availableTags.length > 0 && (
          <div className="space-y-1.5">
            <label htmlFor="kanban-filter-tag" className="text-xs font-semibold text-slate-300">
              Tag métier
            </label>
            <select
              id="kanban-filter-tag"
              value={tagFilter}
              onChange={(e) => setKanbanFilters({ tagFilter: e.target.value })}
              className="liquid-input h-10 w-full cursor-pointer rounded-xl px-3 text-sm"
            >
              <option value="all">Tous les tags</option>
              {availableTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="border-t border-[var(--surface-hairline)] pt-4">
          <button
            type="button"
            onClick={() => setKanbanFilters({ hideEmptyColumns: !hideEmptyColumns })}
            aria-pressed={hideEmptyColumns}
            className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 text-sm font-medium transition-colors ${
              hideEmptyColumns
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700'
                : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {hideEmptyColumns ? (
                <Eye className="h-4 w-4" aria-hidden="true" />
              ) : (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              )}
              Masquer les colonnes vides
            </span>
            <Badge variant={hideEmptyColumns ? 'success' : 'secondary'}>
              {hideEmptyColumns ? 'Actif' : 'Off'}
            </Badge>
          </button>
        </div>
      </Drawer>

      <NewTaskModal isOpen={isNewModalOpen} onClose={() => setIsNewModalOpen(false)} />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={() => setSelectedTaskId(null)} />
    </div>
  );
}
