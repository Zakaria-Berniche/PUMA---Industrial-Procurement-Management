import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Clock, FileText, Plus, X, ChevronRight } from 'lucide-react';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import { generateObjectivePDF } from '../lib/pdfGenerator';
import { TerrainView } from '../components/TerrainView';
import { canViewObjective, getVisibleSites } from '../lib/scope';

export function Tasks() {
  const objectives = useStore((state) => state.objectives);
  const sites = useStore((state) => state.sites);
  const users = useStore((state) => state.users);
  const searchQuery = useStore((state) => state.searchQuery) || '';
  const currentUser = useStore((state) => state.currentUser);
  const hasPermission = useStore((state) => state.hasPermission);
  const getScope = useStore((state) => state.getScope);
  const reportConfig = useStore((state) => state.reportConfig);
  const companyInfo = useStore((state) => state.companyInfo);
  const privacyMode = useStore((state) => state.privacyMode);
  const { tasksFilters, setTasksFilters, resetTasksFilters } = useStore();

  const memoObjectives = React.useMemo(() => objectives || [], [objectives]);
  const memoSites = React.useMemo(() => sites || [], [sites]);
  const memoUsers = React.useMemo(() => users || [], [users]);
  const userScope = getScope(currentUser);
  const visibleSites = React.useMemo(
    () => getVisibleSites(memoSites, currentUser, userScope),
    [memoSites, currentUser, userScope]
  );

  const filter = tasksFilters.statusFilter;
  const siteFilter = tasksFilters.siteFilter;
  const priorityFilter = tasksFilters.priorityFilter;
  const setFilter = (v: string) => setTasksFilters({ statusFilter: v });
  const setSiteFilter = (v: string) => setTasksFilters({ siteFilter: v });
  const setPriorityFilter = (v: string) => setTasksFilters({ priorityFilter: v });

  const [isModalOpen, setIsModalOpen] = useState(false);

  const isFiltered = filter !== 'all' || siteFilter !== 'all' || priorityFilter !== 'all';

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTaskId = searchParams.get('taskId');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(urlTaskId);

  React.useEffect(() => {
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

  const filteredObjectives = React.useMemo(() => {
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
        const matchesTitle = t.title.toLowerCase().includes(query);
        const matchesDesc = (t.description || '').toLowerCase().includes(query);
        const matchesSite = (site?.name || '').toLowerCase().includes(query);
        const matchesAssignee = (assignee?.name || '').toLowerCase().includes(query);
        const matchesId = t.id.toLowerCase().includes(query);

        if (!matchesTitle && !matchesDesc && !matchesSite && !matchesAssignee && !matchesId) {
          return false;
        }
      }

      return true;
    });
  }, [memoObjectives, filter, siteFilter, priorityFilter, searchQuery, memoSites, memoUsers, currentUser, userScope]);

  const canCreate = hasPermission?.(currentUser, 'tasks.create') ?? false;
  const maskClass = privacyMode ? 'privacy-mask' : '';

  return (
    <div className="space-y-5 pb-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Opérations</h1>
            <Badge variant="secondary" className="tabular-nums">
              {filteredObjectives.length}
            </Badge>
            <InfoTooltip
              title="Liste des opérations"
              definition="Regroupe tous les dossiers et procédures de votre périmètre avec leur avancement et échéance."
              howTo="Cliquez sur une ligne pour ouvrir le tiroir détaillé, valider une étape ou générer le rapport PDF."
              impact="Offre un suivi centralisé sans quitter la vue principale."
            />
          </div>
          <p className="mt-1 text-sm text-slate-400">Suivi structuré de vos procédures et dossiers industriels</p>
        </div>

        {canCreate && (
          <div data-tour="tasks-new">
            <Button onClick={() => setIsModalOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouvelle opération
            </Button>
          </div>
        )}
      </div>

      {/* Unified Inline Filter Bar (no hidden drawer clicks required) */}
      <div
        data-tour="tasks-filters"
        className="liquid-glass flex flex-col gap-3 rounded-2xl p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
      >
        <div className="liquid-pill inline-flex self-start rounded-xl p-1">
          {[
            { id: 'all', label: 'Toutes' },
            { id: 'active', label: 'En cours' },
            { id: 'completed', label: 'Atteintes' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filtrer par site"
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="h-10 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3 text-sm text-slate-200 focus:border-emerald-500/50 focus:outline-none"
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
            className="h-10 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3 text-sm text-slate-200 focus:border-emerald-500/50 focus:outline-none"
          >
            <option value="all">Toutes priorités</option>
            <option value="Faible">Faible</option>
            <option value="Normale">Normale</option>
            <option value="Haute">Haute</option>
            <option value="Urgent">Urgent</option>
          </select>

          {isFiltered && (
            <button
              type="button"
              onClick={resetTasksFilters}
              className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-red-500 transition-colors hover:bg-red-500/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* Desktop Structured Operations List */}
      <div data-tour="tasks-list" className="hidden space-y-3 md:block">
        {filteredObjectives.length === 0 ? (
          <div className="liquid-glass flex flex-col items-center justify-center rounded-2xl px-8 py-16 text-center">
            <FileText className="mb-3 h-10 w-10 text-slate-400/50" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-100">Aucune opération trouvée</h3>
            <p className="mt-1 max-w-sm text-sm text-slate-400">
              {searchQuery
                ? `Aucun résultat pour « ${searchQuery} » avec les filtres actifs.`
                : 'Aucune opération dans ce périmètre pour le moment.'}
            </p>
          </div>
        ) : (
          filteredObjectives.map((objective) => {
            const site = memoSites.find((s) => s.id === objective.siteId);
            const assignee = memoUsers.find((u) => u.id === objective.assigneeId);
            const manager = memoUsers.find((u) => u.id === objective.managerId);
            const totalSteps = objective.workflow?.length || 0;
            const doneSteps = (objective.workflow || []).filter((s) => s.status === 'Validé').length;
            const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
            const pctStep = Math.round((pct / 100) * 20) * 5;
            const isOverdue = new Date(objective.dueDate) < new Date() && objective.status !== 'Terminé';

            return (
              <div
                key={objective.id}
                onClick={() => setSelectedTaskId(objective.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTaskId(objective.id);
                  }
                }}
                className="liquid-glass group relative flex cursor-pointer items-stretch overflow-hidden rounded-2xl transition-all hover:border-[var(--surface-hairline-strong)]"
              >
                {/* Subtle left status hairline */}
                <div
                  className={`w-1 shrink-0 ${
                    objective.status === 'En validation'
                      ? 'bg-amber-500'
                      : objective.healthStatus === 'Critique'
                        ? 'bg-red-500'
                        : objective.healthStatus === 'Attention'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                  }`}
                />

                <div className="flex flex-1 flex-col gap-5 p-5 lg:flex-row lg:items-center">
                  {/* Left: identity & metadata */}
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-[11px]">
                        {objective.type}
                      </Badge>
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
                      {objective.priority === 'Urgent' && <Badge variant="destructive">Urgent</Badge>}
                      {objective.priority === 'Haute' && <Badge variant="warning">Haute</Badge>}
                      {site && <span className="text-xs text-slate-400">· {site.name}</span>}
                    </div>

                    <div>
                      <h3 className="truncate text-base font-semibold text-slate-50 transition-colors group-hover:text-emerald-500">
                        {objective.title}
                      </h3>
                      {objective.description && (
                        <p className="mt-0.5 line-clamp-1 text-sm text-slate-400">{objective.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-400">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-6 w-6 border border-[var(--surface-hairline)]">
                          <AvatarImage src={assignee?.avatar} />
                          <AvatarFallback className="text-[10px]">{assignee?.name?.charAt(0) || '?'}</AvatarFallback>
                        </Avatar>
                        <span className="text-slate-200">{assignee?.name || 'Non assigné'}</span>
                      </div>

                      <div className="flex items-center gap-1.5 tabular-nums">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className={isOverdue ? 'font-medium text-red-500' : ''}>
                          {format(new Date(objective.dueDate), 'dd MMM yyyy', { locale: fr })}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 tabular-nums">
                        <span>Risque :</span>
                        <span
                          className={`font-semibold ${
                            objective.riskScore > 70
                              ? 'text-red-500'
                              : objective.riskScore > 40
                                ? 'text-amber-500'
                                : 'text-emerald-500'
                          } ${maskClass}`}
                        >
                          {objective.riskScore}%
                        </span>
                      </div>

                      {objective.quoteAmount !== undefined && objective.quoteAmount > 0 && (
                        <div className={`font-medium tabular-nums text-slate-200 ${maskClass}`}>
                          {objective.quoteAmount.toLocaleString('fr-FR')} {objective.currency || 'DZD'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: progress & actions */}
                  <div className="flex shrink-0 items-center gap-4 border-t border-[var(--surface-hairline)] pt-4 lg:w-64 lg:border-t-0 lg:border-l lg:pl-5 lg:pt-0">
                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Progression</span>
                        <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div className={`h-full rounded-full bg-emerald-500 transition-all duration-300 w-p-${pctStep}`} />
                      </div>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {doneSteps}/{totalSteps} étapes validées
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        generateObjectivePDF(objective, site, assignee, manager, memoUsers, reportConfig, companyInfo);
                      }}
                      title="Exporter le dossier PDF"
                      aria-label={`Exporter ${objective.title} en PDF`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--surface-hairline)] text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
                    >
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Mobile Terrain View */}
      <TerrainView objectives={filteredObjectives} onSelectTask={setSelectedTaskId} />

      <NewTaskModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={handleCloseDetails} />
    </div>
  );
}
