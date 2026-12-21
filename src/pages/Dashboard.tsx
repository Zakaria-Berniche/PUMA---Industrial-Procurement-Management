import React, { useState } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { useStore } from '../store/useStore';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import {
  Activity,
  ShieldCheck,
  Zap,
  AlertCircle,
  FileText,
  LayoutGrid,
  BarChart3,
  Plus,
  Clock,
  CheckCircle2,
  ChevronRight
} from 'lucide-react';
import { Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { NewTaskModal } from '../components/NewTaskModal';
import { TaskDetailsModal } from '../components/TaskDetailsModal';
import { PerformanceInsights } from '../components/admin/PerformanceInsights';
import { generateCOMEXReport } from '../lib/pdfGenerator';
import { FocusModeView } from '../components/FocusModeView';
import { PerformanceDashboard } from '../components/PerformanceDashboard';
import { AnimatePresence, motion } from 'framer-motion';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import { InfoTooltip } from '../components/ui/InfoTooltip';

export function Dashboard() {
  const {
    objectives,
    sites,
    users,
    currentUser,
    hasPermission,
    getScope,
    reportConfig,
    companyInfo,
    setActiveSite,
    dashboardWidgetOrder,
    setDashboardWidgetOrder,
    privacyMode
  } = useStore();

  const canCreate = hasPermission(currentUser, 'tasks.create');
  const userScope = getScope(currentUser);
  const visibleSites = React.useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [siteFilter, setSiteFilter] = useState('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'operations' | 'performance'>('operations');
  const [listFilter, setListFilter] = useState<'all' | 'alerts'>('all');

  const isManager =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Responsable Global' ||
    currentUser?.role === 'Responsable Local';

  const filteredObjectives = React.useMemo(() => {
    return (objectives || []).filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;
      return siteFilter === 'all' || t.siteId === siteFilter;
    });
  }, [objectives, currentUser, userScope, siteFilter]);

  const stats = React.useMemo(
    () => ({
      total: filteredObjectives.length,
      completed: filteredObjectives.filter((o) => o.status === 'Terminé').length,
      critical: filteredObjectives.filter((o) => o.healthStatus === 'Critique').length,
      inProgress: filteredObjectives.filter((o) => o.status === 'En cours' || o.status === 'En validation').length,
      healthRate:
        filteredObjectives.length > 0
          ? Math.round((filteredObjectives.filter((o) => o.healthStatus === 'Stable').length / filteredObjectives.length) * 100)
          : 100
    }),
    [filteredObjectives]
  );

  const healthData = React.useMemo(
    () => [
      { name: 'Stable', value: filteredObjectives.filter((o) => o.healthStatus === 'Stable').length, color: '#10b981' },
      { name: 'Attention', value: filteredObjectives.filter((o) => o.healthStatus === 'Attention').length, color: '#f59e0b' },
      { name: 'Critique', value: filteredObjectives.filter((o) => o.healthStatus === 'Critique').length, color: '#ef4444' }
    ],
    [filteredObjectives]
  );

  const criticalAlerts = React.useMemo(() => {
    return filteredObjectives
      .filter((o) => o.healthStatus === 'Critique' || (o.healthStatus === 'Attention' && new Date(o.dueDate) < new Date()))
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }, [filteredObjectives]);

  const displayedList = listFilter === 'alerts' ? criticalAlerts : filteredObjectives;

  const getDashboardTitle = () => {
    if (viewMode === 'performance') return 'Performance & Analytique';
    switch (currentUser?.role) {
      case 'Admin':
        return 'Pilotage Industriel';
      case 'Responsable Global':
        return 'Pilotage Multi-Sites';
      case 'Responsable Local':
        return 'Pilotage Opérationnel Site';
      case 'Collaborateur':
        return 'Mon Plan de Charge';
      default:
        return 'Tableau de bord';
    }
  };

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(dashboardWidgetOrder);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);
    setDashboardWidgetOrder(items);
  };

  const maskClass = privacyMode ? 'privacy-mask' : '';

  const renderWidget = (id: string) => {
    switch (id) {
      case 'healthRate':
        return (
          <Card className="h-full hover:border-emerald-500/30">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center text-xs font-medium text-slate-400">
                  Taux de santé
                  <InfoTooltip
                    title="Taux de santé SLA"
                    definition="Pourcentage d'opérations actives respectant leurs délais sans risque de dérive."
                    impact="Un taux ≥ 80 % confirme la bonne tenue de vos délais industriels."
                  />
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums ${stats.healthRate >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'} ${maskClass}`}>
                {stats.healthRate}%
              </div>
              <p className="mt-1 text-xs text-slate-400">Opérations en zone verte</p>
            </CardContent>
          </Card>
        );
      case 'inProgress':
        return (
          <Card className="h-full hover:border-blue-500/30">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">En traitement</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums text-slate-50 ${maskClass}`}>
                {stats.inProgress}
              </div>
              <p className="mt-1 text-xs text-slate-400">Missions actives sur {stats.total}</p>
            </CardContent>
          </Card>
        );
      case 'critical':
        return (
          <Card className="h-full hover:border-red-500/30">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center text-xs font-medium text-slate-400">
                  Alertes critiques
                  <InfoTooltip
                    title="Alertes critiques"
                    definition="Nombre d'opérations en retard SLA ou bloquées nécessitant une intervention rapide."
                    howTo="Cliquez sur l'onglet Alertes critiques dans le tableau ci-dessous pour les filtrer immédiatement."
                    impact="Permet de traiter les blocages prioritaires avant impact production."
                  />
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-500/12 text-red-600 dark:text-red-400">
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums ${stats.critical > 0 ? 'text-red-500' : 'text-slate-50'} ${maskClass}`}>
                {stats.critical}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {stats.critical > 0 ? 'Action prioritaire requise' : 'Aucune alerte critique'}
              </p>
            </CardContent>
          </Card>
        );
      case 'completed':
        return (
          <Card className="h-full hover:border-[var(--surface-hairline-strong)]">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Opérations atteintes</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-slate-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums text-slate-50 ${maskClass}`}>
                {stats.completed}
              </div>
              <p className="mt-1 text-xs text-slate-400">Livrées sur la période</p>
            </CardContent>
          </Card>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-300">
      {/* Compact Cockpit Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">{getDashboardTitle()}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {viewMode === 'performance'
              ? 'Suivi SLA, temps de cycle et benchmarking inter-sites'
              : 'Vue synthétique des opérations actives et alertes prioritaires'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isManager && (
            <div data-tour="dashboard-view-switch" className="liquid-pill inline-flex items-center rounded-xl p-1">
              <button
                type="button"
                onClick={() => setViewMode('operations')}
                className={`flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  viewMode === 'operations'
                    ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Opérations
              </button>
              <button
                type="button"
                onClick={() => setViewMode('performance')}
                className={`flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                  viewMode === 'performance'
                    ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                Performance
              </button>
            </div>
          )}

          {viewMode === 'operations' && visibleSites.length > 0 && (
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
          )}

          {currentUser?.siteIds && currentUser.siteIds.length > 1 && (
            <select
              aria-label="Changer de site actif"
              value={currentUser.siteId || ''}
              onChange={(e) => setActiveSite(e.target.value)}
              className="h-10 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 focus:outline-none"
            >
              {visibleSites.map((s) => (
                <option key={s.id} value={s.id}>
                  Actif : {s.name}
                </option>
              ))}
            </select>
          )}

          {isManager && (
            <Button
              variant="outline"
              onClick={() => generateCOMEXReport(filteredObjectives, visibleSites, users, reportConfig, companyInfo)}
            >
              <FileText className="h-4 w-4 text-blue-500" aria-hidden="true" />
              Rapport COMEX
            </Button>
          )}

          {currentUser?.role === 'Collaborateur' && (
            <Button
              variant="outline"
              onClick={() => {
                const nextTask =
                  filteredObjectives.find((o) => o.status === 'En cours') ||
                  filteredObjectives.find((o) => o.status === 'Nouveau');
                if (nextTask) setFocusTaskId(nextTask.id);
              }}
            >
              <Zap className="h-4 w-4 text-blue-500" aria-hidden="true" />
              Mode Focus
            </Button>
          )}

          {canCreate && (
            <Button onClick={() => setIsModalOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouvelle opération
            </Button>
          )}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {viewMode === 'performance' ? (
          <motion.div
            key="perf"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <PerformanceDashboard />
            {isManager && <PerformanceInsights />}
          </motion.div>
        ) : (
          <motion.div
            key="ops"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* 4 Draggable KPI Cards */}
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="kpi-cards" direction="horizontal">
                {(provided) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    data-tour="dashboard-kpis"
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    {dashboardWidgetOrder.map((id, index) => (
                      <Draggable key={id} draggableId={id} index={index}>
                        {(dragProvided, snapshot) => (
                          <div
                            ref={dragProvided.innerRef}
                            {...dragProvided.draggableProps}
                            {...dragProvided.dragHandleProps}
                            className={`cursor-grab active:cursor-grabbing ${snapshot.isDragging ? 'z-50 scale-[1.01]' : ''}`}
                          >
                            {renderWidget(id)}
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>

            {/* Primary Asymmetric Cockpit: Missions List + Health Summary */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-8 flex flex-col">
                <CardHeader className="flex flex-col gap-3 border-b border-[var(--surface-hairline)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle>Flux opérationnel</CardTitle>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Cliquez sur une mission pour ouvrir le tiroir de suivi détaillé
                    </p>
                  </div>
                  <div className="liquid-pill inline-flex self-start rounded-xl p-1">
                    <button
                      type="button"
                      onClick={() => setListFilter('all')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        listFilter === 'all'
                          ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-sm'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      Toutes ({filteredObjectives.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setListFilter('alerts')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        listFilter === 'alerts'
                          ? 'bg-red-500/15 text-red-500'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      Alertes ({criticalAlerts.length})
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="p-2 sm:p-3">
                  {displayedList.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-center">
                      <CheckCircle2 className="mb-3 h-10 w-10 text-emerald-500/40" aria-hidden="true" />
                      <p className="text-sm font-medium text-slate-200">
                        {listFilter === 'alerts' ? 'Aucune alerte prioritaire' : 'Aucune opération dans ce périmètre'}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {listFilter === 'alerts'
                          ? 'Toutes les opérations actives respectent les délais SLA.'
                          : 'Créez une nouvelle opération ou élargissez le filtre de site.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--surface-hairline)]">
                      {displayedList.slice(0, 8).map((obj) => {
                        const assignee = users.find((u) => u.id === obj.assigneeId);
                        const site = sites.find((s) => s.id === obj.siteId);
                        const isOverdue = new Date(obj.dueDate) < new Date() && obj.status !== 'Terminé';

                        return (
                          <button
                            key={obj.id}
                            type="button"
                            onClick={() => setSelectedTaskId(obj.id)}
                            className="group flex w-full items-center gap-4 rounded-xl px-3 py-3.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
                          >
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                obj.healthStatus === 'Critique'
                                  ? 'bg-red-500'
                                  : obj.healthStatus === 'Attention'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                              }`}
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-medium text-slate-50 transition-colors group-hover:text-emerald-500">
                                  {obj.title}
                                </span>
                                {obj.priority === 'Urgent' && <Badge variant="destructive">Urgent</Badge>}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                                <span>{obj.type}</span>
                                {site && <span>· {site.name}</span>}
                                {assignee && <span>· {assignee.name}</span>}
                              </div>
                            </div>

                            <div className="hidden shrink-0 items-center gap-3 sm:flex">
                              <Badge
                                variant={
                                  obj.status === 'Terminé'
                                    ? 'success'
                                    : obj.status === 'Bloqué' || obj.status === 'En retard'
                                      ? 'destructive'
                                      : obj.status === 'En validation'
                                        ? 'warning'
                                        : 'secondary'
                                }
                              >
                                {obj.status}
                              </Badge>

                              <div className="flex min-w-[84px] items-center justify-end gap-1.5 text-xs tabular-nums">
                                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                <span className={isOverdue ? 'font-medium text-red-500' : 'text-slate-400'}>
                                  {format(new Date(obj.dueDate), 'dd MMM', { locale: fr })}
                                </span>
                              </div>

                              <Avatar className="h-7 w-7 border border-[var(--surface-hairline)]">
                                <AvatarImage src={assignee?.avatar} />
                                <AvatarFallback className="text-[10px]">
                                  {assignee?.name?.charAt(0) || '?'}
                                </AvatarFallback>
                              </Avatar>
                            </div>

                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-200"
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-4 flex flex-col justify-between">
                <CardHeader className="border-b border-[var(--surface-hairline)] pb-4">
                  <CardTitle>Répartition santé</CardTitle>
                  <p className="mt-0.5 text-xs text-slate-400">État global du périmètre filtré</p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between pt-5">
                  <div className="relative flex h-[210px] items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={healthData}
                          cx="50%"
                          cy="50%"
                          innerRadius={62}
                          outerRadius={84}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {healthData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--popover)',
                            border: '1px solid var(--surface-hairline-strong)',
                            borderRadius: '12px',
                            color: 'var(--popover-foreground)',
                            fontSize: '12px'
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className={`text-2xl font-semibold tabular-nums text-slate-50 ${maskClass}`}>
                        {stats.healthRate}%
                      </span>
                      <span className="text-[11px] text-slate-400">Santé</span>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 border-t border-[var(--surface-hairline)] pt-4">
                    {healthData.map((item) => (
                      <div key={item.name} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 text-slate-300">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              item.name === 'Stable'
                                ? 'bg-emerald-500'
                                : item.name === 'Attention'
                                  ? 'bg-amber-500'
                                  : 'bg-red-500'
                            }`}
                          />
                          {item.name}
                        </span>
                        <span className={`font-medium tabular-nums text-slate-50 ${maskClass}`}>{item.value}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <NewTaskModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      <TaskDetailsModal taskId={selectedTaskId} isOpen={!!selectedTaskId} onClose={() => setSelectedTaskId(null)} />

      <AnimatePresence>
        {focusTaskId && objectives.find((o) => o.id === focusTaskId) && (
          <FocusModeView task={objectives.find((o) => o.id === focusTaskId)!} onClose={() => setFocusTaskId(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
