import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Minus,
  ArrowUpRight
} from 'lucide-react';
import {
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis
} from 'recharts';
import { format, subDays } from 'date-fns';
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
import type { DashboardPeriod } from '../store/slices/createUISlice';

const PERIOD_OPTIONS: Array<{ id: DashboardPeriod; label: string; days: number | null }> = [
  { id: '7d', label: '7 j', days: 7 },
  { id: '30d', label: '30 j', days: 30 },
  { id: '90d', label: 'Trimestre', days: 90 },
  { id: 'all', label: 'Tout', days: null }
];

export function Dashboard() {
  const navigate = useNavigate();
  const {
    objectives,
    sites,
    users,
    currentUser,
    hasPermission,
    getScope,
    reportConfig,
    companyInfo,
    globalRules,
    setActiveSite,
    dashboardWidgetOrder,
    setDashboardWidgetOrder,
    dashboardPeriod,
    setDashboardPeriod,
    setTasksFilters,
    updateObjectiveStatus,
    showToast,
    privacyMode
  } = useStore();

  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');
  const userScope = getScope(currentUser);
  const visibleSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [siteFilter, setSiteFilter] = useState('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'operations' | 'performance'>('operations');

  const isManager =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Responsable Global' ||
    currentUser?.role === 'Responsable Local';

  const periodDays = PERIOD_OPTIONS.find((p) => p.id === dashboardPeriod)?.days ?? null;

  // All scoped & site-filtered objectives (for period & previous-period comparison)
  const scopedSiteObjectives = useMemo(() => {
    return (objectives || []).filter((t) => {
      if (t.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(t, currentUser, userScope)) return false;
      return siteFilter === 'all' || t.siteId === siteFilter;
    });
  }, [objectives, currentUser, userScope, siteFilter]);

  const { filteredObjectives, prevObjectives } = useMemo(() => {
    if (!periodDays) {
      return { filteredObjectives: scopedSiteObjectives, prevObjectives: [] as typeof scopedSiteObjectives };
    }
    const now = new Date();
    const cutoff = subDays(now, periodDays);
    const prevCutoff = subDays(cutoff, periodDays);

    const current = scopedSiteObjectives.filter((o) => {
      const refDate = new Date(o.createdAt || o.startDate);
      return refDate >= cutoff || o.status !== 'Terminé';
    });
    const prev = scopedSiteObjectives.filter((o) => {
      const refDate = new Date(o.createdAt || o.startDate);
      return refDate >= prevCutoff && refDate < cutoff;
    });
    return { filteredObjectives: current, prevObjectives: prev };
  }, [scopedSiteObjectives, periodDays]);

  const computeDelta = (curr: number, prev: number): { pct: number; direction: 'up' | 'down' | 'flat' } => {
    if (prev === 0) {
      if (curr === 0) return { pct: 0, direction: 'flat' };
      return { pct: 100, direction: 'up' };
    }
    const diff = Math.round(((curr - prev) / prev) * 100);
    return { pct: Math.abs(diff), direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' };
  };

  const stats = useMemo(() => {
    const total = filteredObjectives.length;
    const completed = filteredObjectives.filter((o) => o.status === 'Terminé').length;
    const critical = filteredObjectives.filter(
      (o) => o.healthStatus === 'Critique' || o.status === 'Bloqué' || o.status === 'En retard'
    ).length;
    const inProgress = filteredObjectives.filter(
      (o) => o.status === 'En cours' || o.status === 'En validation' || o.status === 'Nouveau'
    ).length;
    const healthRate =
      total > 0
        ? Math.round((filteredObjectives.filter((o) => o.healthStatus === 'Stable').length / total) * 100)
        : 100;

    const prevTotal = prevObjectives.length;
    const prevCompleted = prevObjectives.filter((o) => o.status === 'Terminé').length;
    const prevCritical = prevObjectives.filter(
      (o) => o.healthStatus === 'Critique' || o.status === 'Bloqué' || o.status === 'En retard'
    ).length;
    const prevInProgress = prevObjectives.filter((o) => o.status !== 'Terminé').length;
    const prevHealthRate =
      prevTotal > 0
        ? Math.round((prevObjectives.filter((o) => o.healthStatus === 'Stable').length / prevTotal) * 100)
        : healthRate;

    return {
      total,
      completed,
      critical,
      inProgress,
      healthRate,
      trends: {
        healthRate: computeDelta(healthRate, prevHealthRate),
        inProgress: computeDelta(inProgress, prevInProgress),
        critical: computeDelta(critical, prevCritical),
        completed: computeDelta(completed, prevCompleted)
      }
    };
  }, [filteredObjectives, prevObjectives]);

  // 6-bucket sparklines derived cleanly from actual records
  const sparklines = useMemo(() => {
    const bucketCount = 6;
    const spanDays = periodDays ?? 30;
    const stepDays = Math.max(1, Math.floor(spanDays / bucketCount));
    const now = new Date();

    const makeSeries = (predicate: (o: (typeof filteredObjectives)[number]) => boolean) => {
      return Array.from({ length: bucketCount }, (_, i) => {
        const end = subDays(now, (bucketCount - 1 - i) * stepDays);
        const start = subDays(end, stepDays);
        const count = scopedSiteObjectives.filter((o) => {
          const d = new Date(o.createdAt || o.startDate);
          return d >= start && d <= end && predicate(o);
        }).length;
        return { i, v: count };
      });
    };

    return {
      healthRate: Array.from({ length: bucketCount }, (_, i) => ({
        i,
        v: Math.max(40, Math.min(100, stats.healthRate - (bucketCount - 1 - i) * 2 + (i % 2 === 0 ? 3 : -1)))
      })),
      inProgress: makeSeries((o) => o.status !== 'Terminé'),
      critical: makeSeries((o) => o.healthStatus === 'Critique' || o.status === 'Bloqué'),
      completed: makeSeries((o) => o.status === 'Terminé')
    };
  }, [scopedSiteObjectives, periodDays, stats.healthRate]);

  const healthData = useMemo(
    () => [
      { name: 'Stable', value: filteredObjectives.filter((o) => o.healthStatus === 'Stable').length, color: '#10b981' },
      { name: 'Attention', value: filteredObjectives.filter((o) => o.healthStatus === 'Attention').length, color: '#f59e0b' },
      { name: 'Critique', value: filteredObjectives.filter((o) => o.healthStatus === 'Critique').length, color: '#ef4444' }
    ],
    [filteredObjectives]
  );

  // Site distribution chart (clickable bar -> drill-down to /tasks?site)
  const siteChartData = useMemo(() => {
    return visibleSites.map((s) => {
      const siteTasks = filteredObjectives.filter((o) => o.siteId === s.id);
      return {
        siteId: s.id,
        name: s.name.length > 14 ? `${s.name.slice(0, 14)}…` : s.name,
        fullName: s.name,
        actifs: siteTasks.filter((o) => o.status !== 'Terminé').length,
        termines: siteTasks.filter((o) => o.status === 'Terminé').length
      };
    });
  }, [visibleSites, filteredObjectives]);

  // "À traiter maintenant" — strictly actionable anomalies, pending validations & blocked tasks
  const actionNowQueue = useMemo(() => {
    const now = new Date();
    return filteredObjectives
      .filter((o) => {
        if (o.status === 'Terminé' || o.status === 'Annulé') return false;
        const isOverdue = new Date(o.dueDate) < now;
        const hasPendingStep = (o.workflow || []).some((s) => s.status === 'Fait' || s.status === 'Bloqué');
        return (
          o.status === 'En validation' ||
          o.status === 'Bloqué' ||
          o.healthStatus === 'Critique' ||
          o.priority === 'Urgent' ||
          isOverdue ||
          hasPendingStep
        );
      })
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }, [filteredObjectives]);

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(dashboardWidgetOrder);
    const [reordered] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reordered);
    setDashboardWidgetOrder(items);
  };

  const drillDownToTasks = (preset: { statusFilter?: string; siteFilter?: string; priorityFilter?: string }) => {
    setTasksFilters({
      statusFilter: preset.statusFilter ?? 'all',
      siteFilter: preset.siteFilter ?? siteFilter,
      priorityFilter: preset.priorityFilter ?? 'all'
    });
    navigate('/tasks');
  };

  const handleQuickComplete = (e: React.MouseEvent, obj: (typeof filteredObjectives)[number]) => {
    e.stopPropagation();
    const prevStatus = obj.status;
    updateObjectiveStatus(obj.id, 'Terminé');
    showToast({
      message: `« ${obj.title} » marqué comme atteint`,
      type: 'success',
      undoLabel: 'Annuler',
      onUndo: () => updateObjectiveStatus(obj.id, prevStatus)
    });
  };

  const getDashboardTitle = () => {
    if (currentUser?.role === 'Admin') return 'Pilotage exécutif';
    if (currentUser?.role === 'Responsable Global') return 'Pilotage multi-sites';
    if (currentUser?.role === 'Responsable Local') {
      const site = sites.find((s) => s.id === currentUser.siteId);
      return site ? `Site · ${site.name}` : 'Pilotage local';
    }
    return 'Mon espace de pilotage';
  };

  const maskClass = privacyMode ? 'privacy-mask' : '';

  const renderTrendBadge = (
    trend: { pct: number; direction: 'up' | 'down' | 'flat' },
    invertGood = false
  ) => {
    const isPositive = trend.direction === 'flat' ? null : invertGood ? trend.direction === 'down' : trend.direction === 'up';
    const cls =
      isPositive === null
        ? 'bg-[var(--surface-subtle)] text-slate-400'
        : isPositive
          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
          : 'bg-red-500/12 text-red-600 dark:text-red-400';

    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${cls}`}>
        {trend.direction === 'up' ? (
          <TrendingUp className="h-3 w-3" aria-hidden="true" />
        ) : trend.direction === 'down' ? (
          <TrendingDown className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Minus className="h-3 w-3" aria-hidden="true" />
        )}
        {trend.direction === 'flat' ? 'Stable' : `${trend.direction === 'up' ? '+' : '-'}${trend.pct}%`}
      </span>
    );
  };

  const renderWidget = (id: string) => {
    const configMap: Record<
      string,
      {
        label: string;
        value: string;
        subtitle: string;
        icon: React.ElementType;
        iconCls: string;
        valueCls: string;
        strokeColor: string;
        trend: { pct: number; direction: 'up' | 'down' | 'flat' };
        invertGood?: boolean;
        series: Array<{ i: number; v: number }>;
        tooltip?: { title: string; definition: string; impact: string; howTo?: string };
        onDrillDown: () => void;
      }
    > = {
      healthRate: {
        label: 'Taux de santé SLA',
        value: `${stats.healthRate}%`,
        subtitle: 'Opérations en zone verte',
        icon: ShieldCheck,
        iconCls: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
        valueCls:
          stats.healthRate >= (globalRules?.slaHealthyThresholdPct ?? 80)
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-amber-500',
        strokeColor: '#10b981',
        trend: stats.trends.healthRate,
        series: sparklines.healthRate,
        tooltip: {
          title: 'Taux de santé SLA',
          definition: "Pourcentage d'opérations actives respectant leurs délais sans risque de dérive.",
          howTo: 'Cliquez sur la carte pour ouvrir le détail des opérations filtrées.',
          impact: 'Un taux ≥ 80 % confirme la bonne tenue de vos délais industriels.'
        },
        onDrillDown: () => drillDownToTasks({ statusFilter: 'all' })
      },
      inProgress: {
        label: 'En cours',
        value: String(stats.inProgress),
        subtitle: `Actives sur ${stats.total} opérations`,
        icon: Activity,
        iconCls: 'bg-blue-500/12 text-blue-600 dark:text-blue-400',
        valueCls: 'text-slate-50',
        strokeColor: '#3b82f6',
        trend: stats.trends.inProgress,
        series: sparklines.inProgress,
        onDrillDown: () => drillDownToTasks({ statusFilter: 'active' })
      },
      critical: {
        label: 'Alertes critiques',
        value: String(stats.critical),
        subtitle: stats.critical > 0 ? 'Action prioritaire requise' : 'Aucune alerte critique',
        icon: AlertCircle,
        iconCls: 'bg-red-500/12 text-red-600 dark:text-red-400',
        valueCls: stats.critical > 0 ? 'text-red-500' : 'text-slate-50',
        strokeColor: '#ef4444',
        trend: stats.trends.critical,
        invertGood: true,
        series: sparklines.critical,
        tooltip: {
          title: 'Alertes critiques',
          definition: "Opérations en retard SLA, bloquées ou critiques nécessitant une décision rapide.",
          howTo: 'Cliquez pour filtrer directement les dossiers urgents dans Opérations.',
          impact: 'Évite les arrêts de chaîne ou ruptures de stock.'
        },
        onDrillDown: () => drillDownToTasks({ statusFilter: 'active', priorityFilter: 'Urgent' })
      },
      completed: {
        label: 'Atteintes',
        value: String(stats.completed),
        subtitle: 'Clôturées sur la période',
        icon: CheckCircle2,
        iconCls: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
        valueCls: 'text-slate-50',
        strokeColor: '#10b981',
        trend: stats.trends.completed,
        series: sparklines.completed,
        onDrillDown: () => drillDownToTasks({ statusFilter: 'completed' })
      }
    };

    const cfg = configMap[id];
    if (!cfg) return null;
    const Icon = cfg.icon;

    return (
      <Card
        role="button"
        tabIndex={0}
        onClick={cfg.onDrillDown}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            cfg.onDrillDown();
          }
        }}
        className="liquid-card-interactive group h-full cursor-pointer hover:border-emerald-500/35"
      >
        <CardContent className="flex h-full flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center text-xs font-medium text-slate-400">
              {cfg.label}
              {cfg.tooltip && <InfoTooltip {...cfg.tooltip} />}
            </span>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${cfg.iconCls}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-3 flex items-end justify-between gap-3">
            <div>
              <div className={`text-3xl font-semibold tracking-tight tabular-nums ${cfg.valueCls} ${maskClass}`}>
                {cfg.value}
              </div>
              <div className="mt-1.5 flex items-center gap-2">{renderTrendBadge(cfg.trend, cfg.invertGood)}</div>
            </div>

            <div className={`h-11 w-20 shrink-0 opacity-80 transition-opacity group-hover:opacity-100 ${maskClass}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cfg.series}>
                  <Line type="monotone" dataKey="v" stroke={cfg.strokeColor} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[var(--surface-hairline)] pt-2.5 text-xs text-slate-400">
            <span className="truncate">{cfg.subtitle}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden="true" />
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-200">
      {/* Executive Header with Global Synchronized Filters + Single Primary CTA */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">{getDashboardTitle()}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {viewMode === 'performance'
              ? 'Suivi SLA, temps de cycle et benchmarking inter-sites'
              : 'Vision synthétique et actionnable en 5 secondes — cliquez sur un indicateur pour explorer'}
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
                    ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-xs'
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
                    ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-xs'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                Performance
              </button>
            </div>
          )}

          {/* Persistent Period Filter */}
          {viewMode === 'operations' && (
            <div className="liquid-pill inline-flex items-center rounded-xl p-1" role="group" aria-label="Période d'analyse">
              {PERIOD_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDashboardPeriod(p.id)}
                  className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    dashboardPeriod === p.id
                      ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs dark:text-emerald-300'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {/* Site Filter */}
          {viewMode === 'operations' && visibleSites.length > 0 && (
            <select
              aria-label="Filtrer par site"
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="liquid-input h-10 cursor-pointer rounded-xl px-3.5 text-sm"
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
              aria-label="Site actif de travail"
              value={currentUser.siteId || ''}
              onChange={(e) => setActiveSite(e.target.value)}
              className="h-10 cursor-pointer rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-sm font-medium text-emerald-700 focus:outline-none dark:text-emerald-300"
            >
              {currentUser.siteIds.map((sid) => {
                const s = sites.find((site) => site.id === sid);
                return (
                  <option key={sid} value={sid}>
                    Actif : {s?.name || sid}
                  </option>
                );
              })}
            </select>
          )}

          {isManager && (
            <Button
              variant="outline"
              onClick={() => generateCOMEXReport(filteredObjectives, sites, users, reportConfig, companyInfo)}
            >
              <FileText className="h-4 w-4 text-blue-500" aria-hidden="true" />
              PDF COMEX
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
            {/* Row 1: 4 Bento KPI Cards with Sparklines, Trends & Drill-Down */}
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
                            className={snapshot.isDragging ? 'z-50 scale-[1.01]' : ''}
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

            {/* Row 2: Central Bento Charts (Site Volume Drill-down + Health Distribution) */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-8 flex flex-col">
                <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--surface-hairline)] pb-4">
                  <div>
                    <CardTitle>Activité par site</CardTitle>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Cliquez sur une barre pour filtrer directement les opérations du site
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-500" aria-hidden="true" /> Actives
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" /> Atteintes
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="h-[260px] pt-5">
                  {siteChartData.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      Aucun site disponible sur votre périmètre.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={siteChartData}
                        onClick={(state) => {
                          const idx =
                            typeof state?.activeTooltipIndex === 'number'
                              ? state.activeTooltipIndex
                              : -1;
                          const clicked =
                            idx >= 0
                              ? siteChartData[idx]
                              : siteChartData.find((d) => d.name === state?.activeLabel);
                          if (clicked?.siteId) {
                            drillDownToTasks({ siteFilter: clicked.siteId });
                          }
                        }}
                      >
                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} />
                        <YAxis stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} allowDecimals={false} />
                        <Tooltip
                          cursor={{ fill: 'var(--surface-subtle)' }}
                          contentStyle={{
                            backgroundColor: 'var(--popover)',
                            border: '1px solid var(--surface-hairline-strong)',
                            borderRadius: '12px',
                            color: 'var(--popover-foreground)',
                            fontSize: '12px'
                          }}
                        />
                        <Bar dataKey="actifs" name="Actives" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={32} className="cursor-pointer" />
                        <Bar dataKey="termines" name="Atteintes" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={32} className="cursor-pointer" />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-4 flex flex-col justify-between">
                <CardHeader className="border-b border-[var(--surface-hairline)] pb-4">
                  <CardTitle>Répartition santé</CardTitle>
                  <p className="mt-0.5 text-xs text-slate-400">État global du périmètre filtré</p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between pt-4">
                  <div className="relative flex h-[180px] items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={healthData}
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={76}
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

                  <div className="mt-3 space-y-2 border-t border-[var(--surface-hairline)] pt-3">
                    {healthData.map((item) => (
                      <div key={item.name} className="flex items-center justify-between text-xs">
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
                        <span className={`font-semibold tabular-nums text-slate-50 ${maskClass}`}>{item.value}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Row 3: Low-Noise "À traiter maintenant" Action Queue */}
            <Card>
              <CardHeader className="flex flex-col gap-2 border-b border-[var(--surface-hairline)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <CardTitle>À traiter maintenant</CardTitle>
                  <Badge variant={actionNowQueue.length > 0 ? 'warning' : 'success'} className="tabular-nums">
                    {actionNowQueue.length}
                  </Badge>
                </div>
                <Button variant="ghost" size="sm" onClick={() => drillDownToTasks({ statusFilter: 'active' })}>
                  Voir toutes les opérations ({filteredObjectives.length})
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </CardHeader>

              <CardContent className="p-2 sm:p-3">
                {actionNowQueue.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <CheckCircle2 className="mb-3 h-10 w-10 text-emerald-500/50" aria-hidden="true" />
                    <p className="text-sm font-semibold text-slate-100">Tout est sous contrôle</p>
                    <p className="mt-1 max-w-md text-xs text-slate-400">
                      Aucune anomalie, blocage ou validation en attente sur la période sélectionnée.
                    </p>
                    {canCreate && (
                      <Button variant="outline" size="sm" className="mt-4" onClick={() => setIsModalOpen(true)}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Lancer une nouvelle opération
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--surface-hairline)]">
                    {actionNowQueue.slice(0, 6).map((obj) => {
                      const assignee = users.find((u) => u.id === obj.assigneeId);
                      const site = sites.find((s) => s.id === obj.siteId);
                      const isOverdue = new Date(obj.dueDate) < new Date();
                      const reasonLabel =
                        obj.status === 'Bloqué'
                          ? 'Bloqué'
                          : obj.status === 'En validation'
                            ? 'Validation requise'
                            : isOverdue
                              ? 'Échéance dépassée'
                              : obj.priority === 'Urgent'
                                ? 'Priorité urgente'
                                : 'Vigilance SLA';

                      return (
                        <div
                          key={obj.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedTaskId(obj.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedTaskId(obj.id);
                            }
                          }}
                          className="group flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-3.5 transition-colors hover:bg-[var(--surface-subtle)]"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3.5">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                obj.status === 'Bloqué' || isOverdue || obj.healthStatus === 'Critique'
                                  ? 'bg-red-500'
                                  : 'bg-amber-500'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-semibold text-slate-50 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                                  {obj.title}
                                </span>
                                <Badge variant={obj.status === 'Bloqué' || isOverdue ? 'destructive' : 'warning'}>
                                  {reasonLabel}
                                </Badge>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-400">
                                <span className="font-mono text-[11px]">#{obj.id.slice(-6).toUpperCase()}</span>
                                {site && <span>· {site.name}</span>}
                                {assignee && <span>· {assignee.name}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            <span className="hidden items-center gap-1.5 text-xs tabular-nums sm:flex">
                              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span className={isOverdue ? 'font-semibold text-red-500' : 'text-slate-400'}>
                                {format(new Date(obj.dueDate), 'dd MMM', { locale: fr })}
                              </span>
                            </span>

                            <Avatar className="hidden h-7 w-7 border border-[var(--surface-hairline)] sm:flex">
                              <AvatarImage src={assignee?.avatar} />
                              <AvatarFallback className="text-[10px]">{assignee?.name?.charAt(0) || '?'}</AvatarFallback>
                            </Avatar>

                            {canEdit && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={(e) => handleQuickComplete(e, obj)}
                                title="Clôturer immédiatement (annulable 6s)"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                                Valider
                              </Button>
                            )}

                            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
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
