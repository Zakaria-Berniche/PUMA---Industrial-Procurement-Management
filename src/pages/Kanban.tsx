import React, { useState } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { useStore } from '../store/useStore';
import { ObjectiveStatus, Objective } from '../types';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Calendar as CalendarIcon, Activity, Plus, Play, Check, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import { canViewObjective, getVisibleSites } from '../lib/scope';

const columns: { id: ObjectiveStatus; title: string; dotColor: string }[] = [
  { id: 'Nouveau', title: 'Nouveau', dotColor: 'bg-slate-400' },
  { id: 'En cours', title: 'En cours', dotColor: 'bg-blue-500' },
  { id: 'En validation', title: 'Validation', dotColor: 'bg-amber-500' },
  { id: 'Terminé', title: 'Atteint', dotColor: 'bg-emerald-500' }
];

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
    setKanbanFilters
  } = useStore();

  const [localObjectives, setLocalObjectives] = useState<Objective[]>(objectives || []);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [blockTargetId, setBlockTargetId] = useState<string | null>(null);

  const userScope = getScope(currentUser);
  const visibleSites = React.useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);

  const siteFilter = kanbanFilters.siteFilter;
  const setSiteFilter = (v: string) => setKanbanFilters({ siteFilter: v });

  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');

  React.useEffect(() => {
    setLocalObjectives(objectives || []);
  }, [objectives]);

  const onDragEnd = (result: DropResult) => {
    if (!canEdit) return;
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    const newStatus = destination.droppableId as ObjectiveStatus;
    const newObjectives = Array.from(localObjectives);
    const index = newObjectives.findIndex((o) => o.id === draggableId);
    if (index > -1) {
      const moved = { ...newObjectives[index], status: newStatus };
      newObjectives.splice(index, 1);
      newObjectives.splice(destination.index, 0, moved);
      setLocalObjectives(newObjectives);
      updateObjectiveStatus(draggableId, newStatus);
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

  const displayObjectives = React.useMemo(() => {
    return (localObjectives || []).filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;
      if (siteFilter !== 'all' && t.siteId !== siteFilter) return false;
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
  }, [localObjectives, siteFilter, searchQuery, sites, users, currentUser, userScope]);

  const objectivesByColumn = React.useMemo(() => {
    return columns.reduce(
      (acc, col) => {
        acc[col.id] = displayObjectives.filter((t) => t.status === col.id);
        return acc;
      },
      {} as Record<string, typeof displayObjectives>
    );
  }, [displayObjectives]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 animate-in fade-in duration-300">
      {/* Header */}
      <div
        data-tour="kanban-header"
        className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h1 className="flex items-center text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
            Flux Kanban
            <InfoTooltip
              title="Tableau Kanban"
              definition="Représentation visuelle de vos opérations par étape d'avancement (Nouveau, En cours, Validation, Atteint)."
              howTo="Glissez une carte vers une autre colonne pour changer son statut, ou cliquez sur son titre pour ouvrir ses détails."
              impact="Permet de repérer immédiatement les goulots d'étranglement sur un site."
            />
          </h1>
          <p className="mt-1 text-sm text-slate-400">Pilotez l’avancement par glisser-déposer ou actions rapides</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filtrer par site"
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="h-10 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-3.5 text-sm text-slate-200 focus:border-emerald-500/50 focus:outline-none"
          >
            <option value="all">Tous mes sites ({visibleSites.length})</option>
            {visibleSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {canCreate && (
            <Button onClick={() => setIsModalOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouvelle opération
            </Button>
          )}
        </div>
      </div>

      {/* Independent-Scroll 4-Column Cockpit Grid (fits cleanly inside viewport) */}
      <div data-tour="kanban-board" className="min-h-0 flex-1">
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="grid h-full min-h-[480px] grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {columns.map((column) => {
              const columnTasks = objectivesByColumn[column.id] || [];
              return (
                <div
                  key={column.id}
                  className="liquid-glass flex min-h-0 flex-col overflow-hidden rounded-2xl"
                >
                  {/* Column sticky header */}
                  <div className="flex shrink-0 items-center justify-between border-b border-[var(--surface-hairline)] px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${column.dotColor}`} />
                      <h2 className="text-sm font-semibold text-slate-100">{column.title}</h2>
                    </div>
                    <Badge variant="secondary" className="tabular-nums">
                      {columnTasks.length}
                    </Badge>
                  </div>

                  {/* Independent vertical scroll per column */}
                  <Droppable droppableId={column.id}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`flex-1 space-y-3 overflow-y-auto p-3 transition-colors custom-scrollbar ${
                          snapshot.isDraggingOver ? 'bg-emerald-500/8' : ''
                        }`}
                      >
                        {columnTasks.length === 0 && (
                          <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[var(--surface-hairline)] text-xs text-slate-400">
                            Déposer une mission ici
                          </div>
                        )}

                        {columnTasks.map((objective, index) => {
                          const assignee = users.find((u) => u.id === objective.assigneeId);
                          const totalSteps = objective.workflow?.length || 0;
                          const doneSteps = (objective.workflow || []).filter((s) => s.status === 'Validé').length;
                          const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
                          const pctStep = Math.round((pct / 100) * 20) * 5;
                          const isOverdue = new Date(objective.dueDate) < new Date() && objective.status !== 'Terminé';

                          return (
                            <Draggable key={objective.id} draggableId={objective.id} index={index} isDragDisabled={!canEdit}>
                              {(dragProvided, dragSnapshot) => (
                                <div
                                  ref={dragProvided.innerRef}
                                  {...dragProvided.draggableProps}
                                  {...dragProvided.dragHandleProps}
                                  onClick={() => setSelectedTaskId(objective.id)}
                                  className={`rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] p-3.5 transition-all hover:border-[var(--surface-hairline-strong)] ${
                                    canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                                  } ${dragSnapshot.isDragging ? 'ring-2 ring-emerald-500/40 shadow-xl' : ''}`}
                                >
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className={`h-2 w-2 shrink-0 rounded-full ${
                                          objective.healthStatus === 'Critique'
                                            ? 'bg-red-500'
                                            : objective.healthStatus === 'Attention'
                                              ? 'bg-amber-500'
                                              : 'bg-emerald-500'
                                        }`}
                                      />
                                      <span className="truncate text-[11px] font-medium text-slate-400">{objective.type}</span>
                                    </div>
                                    <Badge variant={getPriorityVariant(objective.priority)} className="text-[10px]">
                                      {objective.priority}
                                    </Badge>
                                  </div>

                                  <h3 className="text-sm font-medium leading-snug text-slate-50 line-clamp-2">
                                    {objective.title}
                                  </h3>

                                  {totalSteps > 0 && (
                                    <div className="mt-3">
                                      <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                                        <span>Progression</span>
                                        <span>{pct}%</span>
                                      </div>
                                      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                                        <div className={`h-full rounded-full bg-emerald-500 w-p-${pctStep}`} />
                                      </div>
                                    </div>
                                  )}

                                  <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                                    <div className="flex items-center gap-3 tabular-nums">
                                      <span className={`flex items-center gap-1 ${isOverdue ? 'font-medium text-red-500' : ''}`}>
                                        <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                        {format(new Date(objective.dueDate), 'dd MMM', { locale: fr })}
                                      </span>
                                      {objective.auditLog && objective.auditLog.length > 0 && (
                                        <span className="flex items-center gap-1">
                                          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                                          {objective.auditLog.length}
                                        </span>
                                      )}
                                    </div>

                                    <Avatar className="h-6 w-6 border border-[var(--surface-hairline)]">
                                      <AvatarImage src={assignee?.avatar} />
                                      <AvatarFallback className="text-[9px]">
                                        {assignee?.name?.charAt(0) || '?'}
                                      </AvatarFallback>
                                    </Avatar>
                                  </div>

                                  {currentUser?.id === objective.assigneeId &&
                                    (objective.status === 'Nouveau' || objective.status === 'En cours') && (
                                      <div className="mt-3 flex gap-2 border-t border-[var(--surface-hairline)] pt-2.5">
                                        {objective.status === 'Nouveau' && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              updateObjectiveStatus(objective.id, 'En cours');
                                            }}
                                            className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-500/12 text-xs font-medium text-blue-600 dark:text-blue-400 transition-colors hover:bg-blue-500/20"
                                          >
                                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                            Démarrer
                                          </button>
                                        )}
                                        {objective.status === 'En cours' && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              updateObjectiveStatus(objective.id, 'En validation');
                                            }}
                                            className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500/12 text-xs font-medium text-emerald-700 dark:text-emerald-400 transition-colors hover:bg-emerald-500/20"
                                          >
                                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                            Valider
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          title="Signaler un blocage"
                                          aria-label="Signaler un blocage"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setBlockTargetId(objective.id);
                                          }}
                                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500/12 text-red-600 dark:text-red-400 transition-colors hover:bg-red-500/20"
                                        >
                                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                      </div>
                                    )}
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
      </div>

      <NewTaskModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={() => setSelectedTaskId(null)} />
      <ConfirmDialog
        isOpen={!!blockTargetId}
        onClose={() => setBlockTargetId(null)}
        onConfirm={(reason) => {
          if (blockTargetId && reason) {
            updateObjectiveStatus(blockTargetId, 'Bloqué');
          }
        }}
        title="Signaler un blocage"
        description="Indiquez brièvement la cause du blocage pour alerter le responsable."
        inputLabel="Motif du blocage"
        inputPlaceholder="Ex: Pièce manquante, attente validation fournisseur..."
        requireInput
        variant="warning"
        confirmLabel="Marquer comme bloqué"
      />
    </div>
  );
}
