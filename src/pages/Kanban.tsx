import React, { useMemo, useState } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { useStore } from '../store/useStore';
import { ObjectiveStatus, Objective } from '../types';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Calendar as CalendarIcon, Plus, EyeOff, Eye, X } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { canViewObjective, getVisibleSites } from '../lib/scope';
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

export function Kanban() {
  const {
    objectives,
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
  const [modalStatus, setModalStatus] = useState<ObjectiveStatus | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const userScope = getScope(currentUser);
  const visibleSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);

  const { siteFilter, assigneeFilter, priorityFilter, tagFilter, hideEmptyColumns } = kanbanFilters;
  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');

  React.useEffect(() => {
    setLocalObjectives(objectives || []);
  }, [objectives]);

  // Unique tags available for 1-click quick filtering
  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    (localObjectives || []).forEach((o) => {
      (o.tags || []).forEach((t) => tagSet.add(t));
    });
    return Array.from(tagSet).sort();
  }, [localObjectives]);

  const onDragEnd = (result: DropResult) => {
    if (!canEdit) return;
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    const newStatus = destination.droppableId as ObjectiveStatus;
    const prevStatus = source.droppableId as ObjectiveStatus;
    const newObjectives = Array.from(localObjectives);
    const index = newObjectives.findIndex((o) => o.id === draggableId);
    if (index > -1) {
      const targetTask = newObjectives[index];
      const moved = { ...targetTask, status: newStatus };
      newObjectives.splice(index, 1);
      newObjectives.splice(destination.index, 0, moved);
      // Optimistic UI update
      setLocalObjectives(newObjectives);
      updateObjectiveStatus(draggableId, newStatus);

      if (newStatus !== prevStatus) {
        showToast({
          message: `« ${targetTask.title} » déplacé vers ${newStatus}`,
          type: 'success',
          undoLabel: 'Annuler',
          onUndo: () => updateObjectiveStatus(draggableId, prevStatus)
        });
      }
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
      if (!canViewObjective(t, currentUser, userScope)) return false;
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
      if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (tagFilter !== 'all' && !(t.tags || []).includes(tagFilter)) return false;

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
    siteFilter,
    assigneeFilter,
    priorityFilter,
    tagFilter,
    searchQuery,
    sites,
    users,
    currentUser,
    userScope
  ]);

  const objectivesByColumn = useMemo(() => {
    return COLUMNS.reduce(
      (acc, col) => {
        acc[col.id] = displayObjectives.filter((t) => t.status === col.id);
        return acc;
      },
      {} as Record<string, Objective[]>
    );
  }, [displayObjectives]);

  const visibleColumns = hideEmptyColumns
    ? COLUMNS.filter((c) => (objectivesByColumn[c.id] || []).length > 0)
    : COLUMNS;

  const hasActiveFilters =
    siteFilter !== 'all' || assigneeFilter !== 'all' || priorityFilter !== 'all' || tagFilter !== 'all';

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-in fade-in duration-200">
      {/* Header */}
      <div
        data-tour="kanban-header"
        className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h1 className="flex items-center text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
            Flux Kanban
            <InfoTooltip
              title="Pilotage visuel Kanban"
              definition="Colonnes de hauteur égale à défilement indépendant avec indicateur de charge et annulation (Undo 6s) après déplacement."
              howTo="Glissez une carte vers une autre colonne, cliquez sur « + » dans une colonne pour créer une opération directement au bon statut, ou filtrez par responsable/priorité."
              impact="Visualise instantanément la charge en cours et fluidifie les passages d'étapes."
            />
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Glisser-déposer fluide avec annulation rapide · {displayObjectives.length} opération(s) affichée(s)
          </p>
        </div>

        {canCreate && (
          <Button onClick={() => setModalStatus('Nouveau')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouvelle opération
          </Button>
        )}
      </div>

      {/* Quick Filters Bar: Site, Assignee, Priority, Tag + Hide Empty Columns */}
      <div className="liquid-glass flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrer par site"
            value={siteFilter}
            onChange={(e) => setKanbanFilters({ siteFilter: e.target.value })}
            className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
          >
            <option value="all">Tous sites ({visibleSites.length})</option>
            {visibleSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par responsable"
            value={assigneeFilter}
            onChange={(e) => setKanbanFilters({ assigneeFilter: e.target.value })}
            className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
          >
            <option value="all">Tous responsables</option>
            {(users || []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par priorité"
            value={priorityFilter}
            onChange={(e) => setKanbanFilters({ priorityFilter: e.target.value })}
            className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
          >
            <option value="all">Toutes priorités</option>
            <option value="Urgent">Urgent</option>
            <option value="Haute">Haute</option>
            <option value="Normale">Normale</option>
            <option value="Faible">Faible</option>
          </select>

          {availableTags.length > 0 && (
            <select
              aria-label="Filtrer par tag"
              value={tagFilter}
              onChange={(e) => setKanbanFilters({ tagFilter: e.target.value })}
              className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">Tous les tags</option>
              {availableTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetKanbanFilters}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-red-500 hover:bg-red-500/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Réinitialiser
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setKanbanFilters({ hideEmptyColumns: !hideEmptyColumns })}
          aria-pressed={hideEmptyColumns}
          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
            hideEmptyColumns
              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-300 hover:text-slate-50'
          }`}
        >
          {hideEmptyColumns ? (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Masquer colonnes vides
        </button>
      </div>

      {/* Equal-Height Independent-Scroll Columns */}
      <div data-tour="kanban-board" className="min-h-0 flex-1">
        {visibleColumns.length === 0 ? (
          <div className="liquid-glass flex h-full flex-col items-center justify-center rounded-2xl p-10 text-center">
            <p className="text-sm font-semibold text-slate-100">Aucune colonne avec des opérations correspondantes</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                resetKanbanFilters();
              }}
            >
              Afficher toutes les colonnes
            </Button>
          </div>
        ) : (
          <DragDropContext onDragEnd={onDragEnd}>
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

                return (
                  <div key={column.id} className="liquid-glass flex min-h-0 flex-col overflow-hidden rounded-2xl">
                    {/* Sticky Column Header with Count, Workload Bar & Direct "+" */}
                    <div className="shrink-0 border-b border-[var(--surface-hairline)] px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full ${column.dotColor}`} aria-hidden="true" />
                          <h2 className="text-sm font-semibold text-slate-50">{column.title}</h2>
                          <Badge variant={isOverloaded ? 'destructive' : 'secondary'} className="tabular-nums">
                            {columnTasks.length}
                          </Badge>
                        </div>

                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => setModalStatus(column.id)}
                            aria-label={`Ajouter une opération dans ${column.title}`}
                            title={`Nouvelle opération (${column.title})`}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-emerald-500"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Visual Workload Indicator */}
                      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isOverloaded ? 'bg-red-500' : column.barColor
                          } w-p-${loadPct}`}
                        />
                      </div>
                    </div>

                    {/* Independent Vertical Scroll Column */}
                    <Droppable droppableId={column.id}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`flex-1 space-y-2.5 overflow-y-auto p-3 transition-colors custom-scrollbar ${
                            snapshot.isDraggingOver ? 'bg-emerald-500/[0.08] ring-2 ring-inset ring-emerald-500/35' : ''
                          }`}
                        >
                          {columnTasks.length === 0 && (
                            <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[var(--surface-hairline)] text-xs text-slate-400">
                              Déposer une opération ici
                            </div>
                          )}

                          {columnTasks.map((objective, index) => {
                            const assignee = users.find((u) => u.id === objective.assigneeId);
                            const isOverdue =
                              new Date(objective.dueDate) < new Date() && objective.status !== 'Terminé';

                            return (
                              <Draggable
                                key={objective.id}
                                draggableId={objective.id}
                                index={index}
                                isDragDisabled={!canEdit}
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
                                      dragSnapshot.isDragging
                                        ? 'liquid-glass-strong scale-[1.02] ring-2 ring-emerald-500/45 shadow-xl'
                                        : ''
                                    }`}
                                  >
                                    {/* Strictly <= 5 clean info points: ID, Priority, Short Title, Due Date, Assignee Avatar */}
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                      <span className="font-mono text-[11px] text-slate-400">
                                        #{objective.id.slice(-6).toUpperCase()}
                                      </span>
                                      <Badge variant={getPriorityVariant(objective.priority)} className="text-[10px]">
                                        {objective.priority}
                                      </Badge>
                                    </div>

                                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-50 transition-colors group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                                      {objective.title}
                                    </h3>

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

                    {/* Discrete Column Footer Quick-Add */}
                    {canCreate && (
                      <div className="shrink-0 border-t border-[var(--surface-hairline)] p-2">
                        <button
                          type="button"
                          onClick={() => setModalStatus(column.id)}
                          className="flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Ajouter dans {column.title}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </DragDropContext>
        )}
      </div>

      <NewTaskModal
        isOpen={modalStatus !== null}
        defaultStatus={modalStatus || 'Nouveau'}
        onClose={() => setModalStatus(null)}
      />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={() => setSelectedTaskId(null)} />
    </div>
  );
}
