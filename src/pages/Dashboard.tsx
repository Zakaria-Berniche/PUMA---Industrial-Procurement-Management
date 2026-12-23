import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  History,
  Lock,
  MessageSquare,
  Minus,
  PauseCircle,
  Plus,
  RotateCcw,
  ShieldCheck,
  Timer,
  TrendingDown,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { NewTaskModal } from '../components/NewTaskModal';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { CriticalDeadlinesModal } from '../components/dashboard/CriticalDeadlinesModal';
import { PerformanceAnalyticsModal } from '../components/dashboard/PerformanceAnalyticsModal';
import {
  buildActivityFeed,
  computeComplianceMetrics,
  computeCycleMetrics,
  DASHBOARD_PERIOD_OPTIONS,
  DOSSIER_FLOW_LABELS,
  DOSSIER_FLOW_SHORT_LABELS,
  getActiveStepSummary,
  isActiveObjective,
  isBlockedObjective,
  isCritical48hObjective,
  isOverdueObjective,
  matchesDossierFlowFilter,
  matchesStatusFilter,
  resolveDossierCategory,
  sortActionQueue,
  splitByPeriod,
  type ActivityFeedItem,
  type DashboardStatusFilter,
  type DossierFlowCategory,
  type DossierFlowFilter
} from '../components/dashboard/dashboardHelpers';
import { canViewObjective } from '../lib/scope';
import { evaluateObjectiveSla, resolveObjectiveScope } from '../lib/slaUtils';
import { normalizeForSearch } from '../lib/textNormalization';
import { canTransitionObjectiveStatus, isObjectiveLaunched } from '../lib/workflowStateMachine';
import type { Objective } from '../types';

const FLOW_ORDER: Array<{
  key: DossierFlowCategory;
  fillClass: string;
  dotClass: string;
  badgeClass: string;
}> = [
  {
    key: 'local_biens',
    fillClass: 'fill-emerald-500',
    dotClass: 'bg-emerald-500',
    badgeClass: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700'
  },
  {
    key: 'local_services',
    fillClass: 'fill-blue-500',
    dotClass: 'bg-blue-500',
    badgeClass: 'border-blue-500/20 bg-blue-500/10 text-blue-700'
  },
  {
    key: 'comex_import',
    fillClass: 'fill-violet-500',
    dotClass: 'bg-violet-500',
    badgeClass: 'border-violet-500/20 bg-violet-500/10 text-violet-700'
  },
  {
    key: 'fast_track',
    fillClass: 'fill-amber-500',
    dotClass: 'bg-amber-500',
    badgeClass: 'border-amber-500/25 bg-amber-500/12 text-amber-800'
  }
];

function getFlowBadgeClass(flow: DossierFlowCategory): string {
  return FLOW_ORDER.find((f) => f.key === flow)?.badgeClass ?? 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-200';
}

function renderActivityIcon(tone: ActivityFeedItem['tone'], label: string) {
  if (label === 'Commentaire') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-slate-300">
        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    );
  }
  switch (tone) {
    case 'success':
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      );
    case 'danger':
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-red-500/12 text-red-600">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      );
    case 'warning':
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      );
    case 'info':
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-600">
          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      );
    default:
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-slate-400">
          <History className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      );
  }
}

export function Dashboard() {
  const navigate = useNavigate();
  const {
    objectives,
    sites,
    users,
    workflowTemplates,
    currentUser,
    hasPermission,
    getScope,
    reportConfig,
    companyInfo,
    comexConfig,
    globalRules,
    dashboardPeriod,
    setDashboardPeriod,
    setTasksFilters,
    updateObjectiveStatus,
    showToast,
    privacyMode,
    searchQuery,
    setSearchQuery,
    isInitialDataLoading
  } = useStore();

  const canCreate = hasPermission(currentUser, 'tasks.create');
  const canEdit = hasPermission(currentUser, 'tasks.edit');
  const userScope = getScope(currentUser);
  const isManager =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Responsable Global' ||
    currentUser?.role === 'Responsable Local';

  const [dossierTypeFilter, setDossierTypeFilter] = useState<DossierFlowFilter>('all');
  const [statusFilter, setStatusFilter] = useState<DashboardStatusFilter>('all');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [duplicateEditorSource, setDuplicateEditorSource] = useState<Objective | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isDeadlinesModalOpen, setIsDeadlinesModalOpen] = useState(false);
  const [isPerformanceModalOpen, setIsPerformanceModalOpen] = useState(false);
  const [taskToComplete, setTaskToComplete] = useState<Objective | null>(null);
  const [nowRefMs] = useState(() => Date.now());

  const activePeriodId = dashboardPeriod === 'all' ? '365d' : dashboardPeriod;
  const maskClass = privacyMode ? 'privacy-mask' : '';

  // 1. RBAC-scoped + search + dossier-type filtered pool (for period & KPI comparison)
  const scopedBaseObjectives = useMemo(() => {
    const q = normalizeForSearch(searchQuery || '');
    const siteMap = new Map((sites || []).map((s) => [s.id, s.name]));
    const userMap = new Map((users || []).map((u) => [u.id, u.name]));

    return (objectives || []).filter((o) => {
      if (o.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(o, currentUser, userScope)) return false;
      if (!matchesDossierFlowFilter(o, dossierTypeFilter, workflowTemplates)) return false;
      if (q) {
        const hay = normalizeForSearch(
          [
            o.title,
            o.description || '',
            o.id,
            o.internalReference || '',
            o.department,
            o.type,
            o.supplierName || '',
            ...(o.tags || []),
            siteMap.get(o.siteId) || '',
            userMap.get(o.assigneeId) || ''
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [objectives, currentUser, userScope, dossierTypeFilter, workflowTemplates, searchQuery, sites, users]);

  // 2. Period split (current vs previous period for compliance delta)
  const { current: periodObjectives, previous: prevPeriodObjectives } = useMemo(
    () => splitByPeriod(scopedBaseObjectives, dashboardPeriod, nowRefMs),
    [scopedBaseObjectives, dashboardPeriod, nowRefMs]
  );

  // 3. Status-filtered pool for Zone C list & activity
  const statusFilteredObjectives = useMemo(
    () => periodObjectives.filter((o) => matchesStatusFilter(o, statusFilter, nowRefMs)),
    [periodObjectives, statusFilter, nowRefMs]
  );

  // 4. Zone B KPIs (computed on periodObjectives so clicking KPI filters never wipes the KPI strip)
  const kpiData = useMemo(() => {
    const activeOps = periodObjectives.filter(isActiveObjective);
    const overdueOps = activeOps.filter((o) => isOverdueObjective(o, nowRefMs));
    const critical48hOps = activeOps.filter((o) => isCritical48hObjective(o, nowRefMs));
    const blockedOps = activeOps.filter(isBlockedObjective);

    let localActive = 0;
    let comexActive = 0;
    let pausedCount = 0;
    let totalPausedMs = 0;
    const partyBreakdown: Record<'Banque' | 'Douane' | 'Fournisseur', number> = {
      Banque: 0,
      Douane: 0,
      Fournisseur: 0
    };
    const volumeByCurrency = new Map<string, number>();
    let pricedCount = 0;

    for (const op of activeOps) {
      const scope = resolveObjectiveScope(op, workflowTemplates);
      if (scope === 'COMEX') comexActive += 1;
      else localActive += 1;

      const sla = evaluateObjectiveSla(op, nowRefMs);
      totalPausedMs += sla.totalPausedMs;
      if (sla.level === 'paused') {
        pausedCount += 1;
        const party = sla.waitingThirdParty || 'Fournisseur';
        partyBreakdown[party] = (partyBreakdown[party] || 0) + 1;
      }

      if (typeof op.quoteAmount === 'number' && op.quoteAmount > 0) {
        pricedCount += 1;
        const cur = (op.currency || 'DZD').toUpperCase();
        volumeByCurrency.set(cur, (volumeByCurrency.get(cur) || 0) + op.quoteAmount);
      }
    }

    const currencies = Array.from(volumeByCurrency.entries())
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => b.amount - a.amount);

    const cycle = computeCycleMetrics(periodObjectives, nowRefMs);
    const compliance = computeComplianceMetrics(periodObjectives, prevPeriodObjectives, nowRefMs);

    return {
      activeOps,
      overdueOps: sortActionQueue(overdueOps, nowRefMs),
      critical48hOps: sortActionQueue(critical48hOps, nowRefMs),
      blockedCount: blockedOps.length,
      localActive,
      comexActive,
      cycle,
      compliance,
      procurementSnapshot: {
        pausedCount,
        totalPausedMs,
        partyBreakdown,
        currencies,
        pricedCount,
        localCount: localActive,
        comexCount: comexActive
      }
    };
  }, [periodObjectives, prevPeriodObjectives, workflowTemplates, nowRefMs]);

  // 5. Zone C Left — Action queue ("À traiter maintenant")
  const actionQueue = useMemo(() => {
    const base =
      statusFilter === 'all'
        ? statusFilteredObjectives.filter(isActiveObjective)
        : statusFilteredObjectives;
    return sortActionQueue(base, nowRefMs);
  }, [statusFilteredObjectives, statusFilter, nowRefMs]);

  // 6. Zone C Center — SLA Health segmented bar + Horizontal flow breakdown
  const slaHealthBreakdown = useMemo(() => {
    const active = kpiData.activeOps;
    let onTime = 0;
    let atRisk = 0;
    let overdue = 0;
    let paused = 0;

    for (const op of active) {
      const sla = evaluateObjectiveSla(op, nowRefMs);
      if (sla.level === 'paused') {
        paused += 1;
      } else if (isOverdueObjective(op, nowRefMs)) {
        overdue += 1;
      } else if (
        isCritical48hObjective(op, nowRefMs) ||
        isBlockedObjective(op) ||
        sla.level === 'orange' ||
        op.healthStatus === 'Attention'
      ) {
        atRisk += 1;
      } else {
        onTime += 1;
      }
    }

    const total = active.length;
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
    const rawOnTime = total > 0 ? (onTime / total) * 100 : 100;
    const rawAtRisk = total > 0 ? (atRisk / total) * 100 : 0;
    const rawOverdue = total > 0 ? (overdue / total) * 100 : 0;
    const rawPaused = total > 0 ? (paused / total) * 100 : 0;

    return {
      total,
      onTime,
      atRisk,
      overdue,
      paused,
      onTimePct: total > 0 ? pct(onTime) : 100,
      atRiskPct: pct(atRisk),
      overduePct: pct(overdue),
      pausedPct: pct(paused),
      svgSegments: {
        onTimeW: rawOnTime,
        atRiskX: rawOnTime,
        atRiskW: rawAtRisk,
        overdueX: rawOnTime + rawAtRisk,
        overdueW: rawOverdue,
        pausedX: rawOnTime + rawAtRisk + rawOverdue,
        pausedW: rawPaused
      }
    };
  }, [kpiData.activeOps, nowRefMs]);

  const flowBreakdown = useMemo(() => {
    // Evaluate over period objectives (ignoring dossierTypeFilter? Keeping aligned with periodObjectives for clear filtered context)
    const activePool = kpiData.activeOps;
    const counts: Record<DossierFlowCategory, number> = {
      local_biens: 0,
      local_services: 0,
      comex_import: 0,
      fast_track: 0
    };
    for (const op of activePool) {
      const cat = resolveDossierCategory(op, workflowTemplates);
      counts[cat] += 1;
    }
    const total = activePool.length;
    return FLOW_ORDER.map((meta) => ({
      ...meta,
      label: DOSSIER_FLOW_SHORT_LABELS[meta.key],
      count: counts[meta.key],
      pct: total > 0 ? Math.round((counts[meta.key] / total) * 100) : 0
    }));
  }, [kpiData.activeOps, workflowTemplates]);

  // 7. Zone C Right — Recent activity feed
  const activityFeed = useMemo(
    () => buildActivityFeed(statusFilteredObjectives.length > 0 ? statusFilteredObjectives : periodObjectives, users, 25),
    [statusFilteredObjectives, periodObjectives, users]
  );

  const hasActiveFilters =
    dossierTypeFilter !== 'all' || statusFilter !== 'all' || (searchQuery || '').trim().length > 0;

  const resetAllFilters = () => {
    setDossierTypeFilter('all');
    setStatusFilter('all');
    if (searchQuery) setSearchQuery('');
  };

  const drillDownToTasks = () => {
    setTasksFilters({
      statusFilter:
        statusFilter === 'overdue'
          ? 'En retard'
          : statusFilter === 'blocked'
            ? 'Bloqué'
            : statusFilter === 'active'
              ? 'active'
              : 'all',
      siteFilter: 'all',
      priorityFilter: dossierTypeFilter === 'fast_track' ? 'Urgent' : 'all',
      scopeFilter: dossierTypeFilter === 'comex_import' ? 'COMEX' : 'all',
      slaFilter: statusFilter === 'overdue' ? 'red' : 'all'
    });
    navigate('/tasks');
  };

  const handleRequestQuickComplete = (obj: Objective) => {
    const check = canTransitionObjectiveStatus(obj.status, 'Terminé');
    if (!check.allowed) {
      showToast({
        message: check.error || 'Action impossible : cette opération est déjà verrouillée.',
        type: 'error',
        durationMs: 6000
      });
      return;
    }
    setTaskToComplete(obj);
  };

  const handleConfirmQuickComplete = async () => {
    if (!taskToComplete) return;
    const ok = await updateObjectiveStatus(taskToComplete.id, 'Terminé');
    if (ok) {
      showToast({
        message: `« ${taskToComplete.title} » clôturé et verrouillé définitivement`,
        type: 'success',
        durationMs: 5500
      });
    }
    setTaskToComplete(null);
  };

  const getDashboardTitle = () => {
    if (currentUser?.role === 'Admin') return 'Vue globale';
    if (currentUser?.role === 'Responsable Global') return 'Vue multi-sites';
    if (currentUser?.role === 'Responsable Local') {
      const site = sites.find((s) => s.id === currentUser.siteId);
      return site ? `Site · ${site.name}` : 'Mon site';
    }
    return 'Mon espace';
  };

  const healthyThreshold = globalRules?.slaHealthyThresholdPct ?? 80;

  if (isInitialDataLoading && (objectives || []).length === 0) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-200 lg:overflow-hidden">
      {/* =====================================================================
          ZONE A — Ultra-compact single-line cockpit command bar (~52px)
         ===================================================================== */}
      <section
        aria-label="Barre de pilotage du tableau de bord"
        data-tour="dashboard-toolbar"
        className="liquid-glass flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 xl:h-[52px] xl:flex-nowrap xl:py-0"
      >
        {/* Left: Compact Title + Period Selector */}
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-sm font-semibold tracking-tight text-slate-50 xl:text-base">
            {getDashboardTitle()}
          </h1>

          <span className="hidden h-4 w-px shrink-0 bg-[var(--surface-hairline-strong)] sm:block" aria-hidden="true" />

          <div
            className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
            role="group"
            aria-label="Période d'analyse"
          >
            {DASHBOARD_PERIOD_OPTIONS.map((p) => {
              const isSelected = activePeriodId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setDashboardPeriod(p.id)}
                  className={`h-7 cursor-pointer rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Inline Global Filters + Single Primary CTA */}
        <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
          <select
            aria-label="Filtrer par type d’opération"
            value={dossierTypeFilter}
            onChange={(e) => setDossierTypeFilter(e.target.value as DossierFlowFilter)}
            className="liquid-input h-8 cursor-pointer rounded-xl px-2.5 text-xs font-medium"
          >
            <option value="all">Tous les types</option>
            <option value="local_biens">Achat local</option>
            <option value="local_services">Services</option>
            <option value="comex_import">Import</option>
            <option value="fast_track">Urgent</option>
          </select>

          <select
            aria-label="Filtrer par statut"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as DashboardStatusFilter)}
            className="liquid-input h-8 cursor-pointer rounded-xl px-2.5 text-xs font-medium"
          >
            <option value="all">Tous statuts</option>
            <option value="active">En cours</option>
            <option value="overdue">En retard</option>
            <option value="blocked">Bloquée</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              aria-label="Réinitialiser les filtres"
              title="Réinitialiser les filtres"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[var(--surface-subtle-hover)] hover:text-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">Effacer</span>
            </button>
          )}

          {canCreate && (
            <Button
              type="button"
              size="sm"
              className="min-h-[34px] h-[34px] shrink-0 px-3 text-xs font-semibold"
              onClick={() => setIsNewModalOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nouvelle opération
            </Button>
          )}
        </div>
      </section>

      {/* =====================================================================
          ZONE B — Compact Horizontal KPI Strip (5 interactive anchors on 1 row)
         ===================================================================== */}
      <section
        aria-label="Indicateurs clés de pilotage"
        data-tour="dashboard-kpis"
        className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
      >
        {/* KPI 1: Dossiers actifs (Local vs COMEX) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'));
            }
          }}
          className={`liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2.5 transition-all ${
            statusFilter === 'active' ? 'border-emerald-500/50 ring-1 ring-emerald-500/25' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-slate-400">Opérations en cours</span>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-600">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className={`text-2xl font-semibold leading-none tracking-tight text-slate-50 tabular-nums ${maskClass}`}>
              {kpiData.activeOps.length}
            </span>
            {statusFilter === 'active' && (
              <span className="rounded-full bg-emerald-500/14 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                Filtre actif
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
            <span className="truncate">
              Local <strong className="font-semibold text-slate-100">{kpiData.localActive}</strong> · Import{' '}
              <strong className="font-semibold text-slate-100">{kpiData.comexActive}</strong>
            </span>
            <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
          </div>
        </div>

        {/* KPI 2: En retard — clickable emergency filter */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setStatusFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'));
            }
          }}
          className={`liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2.5 transition-all ${
            statusFilter === 'overdue'
              ? 'border-red-500/55 ring-1 ring-red-500/25'
              : kpiData.overdueOps.length > 0
                ? 'border-red-500/25'
                : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-slate-400">En retard</span>
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                kpiData.overdueOps.length > 0
                  ? 'bg-red-500/14 text-red-600'
                  : 'bg-emerald-500/12 text-emerald-600'
              }`}
            >
              {kpiData.overdueOps.length > 0 ? (
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-semibold leading-none tracking-tight tabular-nums ${
                kpiData.overdueOps.length > 0 ? 'text-red-600' : 'text-emerald-600'
              } ${maskClass}`}
            >
              {kpiData.overdueOps.length}
            </span>
            {statusFilter === 'overdue' ? (
              <span className="rounded-full bg-red-500/14 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                Urgences
              </span>
            ) : kpiData.blockedCount > 0 ? (
              <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                +{kpiData.blockedCount} bloquée{kpiData.blockedCount > 1 ? 's' : ''}
              </span>
            ) : null}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-400">
            <span className="truncate">
              {kpiData.overdueOps.length > 0 ? 'Voir les retards' : 'Tout est dans les temps'}
            </span>
            <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
          </div>
        </div>

        {/* KPI 3: À finir bientôt (< 48h) — opens Quick Action XL Modal */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsDeadlinesModalOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsDeadlinesModalOpen(true);
            }
          }}
          className={`liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2.5 transition-all ${
            kpiData.critical48hOps.length > 0 ? 'border-amber-500/30' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-slate-400">Bientôt dues (&lt; 48h)</span>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/14 text-amber-600">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-semibold leading-none tracking-tight tabular-nums ${
                kpiData.critical48hOps.length > 0 ? 'text-amber-700' : 'text-slate-50'
              } ${maskClass}`}
            >
              {kpiData.critical48hOps.length}
            </span>
            <span className="rounded-full bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              Actions rapides
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-400">
            <span className="truncate">
              {kpiData.critical48hOps.length > 0 ? 'Traiter maintenant' : 'Voir la liste'}
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </div>

        {/* KPI 4: Durée moyenne — opens Performance XL Modal */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsPerformanceModalOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsPerformanceModalOpen(true);
            }
          }}
          className="liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2.5 transition-all"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-slate-400">Durée moyenne</span>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-500/12 text-violet-600">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5">
            <span className={`text-2xl font-semibold leading-none tracking-tight text-slate-50 tabular-nums ${maskClass}`}>
              {kpiData.cycle.avgCycleLabel}
            </span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                kpiData.cycle.isWithinTarget
                  ? 'bg-emerald-500/12 text-emerald-700'
                  : 'bg-amber-500/15 text-amber-800'
              }`}
            >
              objectif {kpiData.cycle.targetLabel}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-400">
            <span className="truncate">Délai prévu · {kpiData.cycle.basisLabel}</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </div>

        {/* KPI 5: Respect des délais — opens Performance XL Modal */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsPerformanceModalOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsPerformanceModalOpen(true);
            }
          }}
          className="liquid-glass liquid-card-interactive group col-span-2 flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2.5 transition-all sm:col-span-1"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="flex min-w-0 items-center text-[11px] font-medium text-slate-400">
              <span className="truncate">Respect des délais</span>
            </span>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-semibold leading-none tracking-tight tabular-nums ${
                kpiData.compliance.rate >= healthyThreshold ? 'text-emerald-600' : 'text-amber-600'
              } ${maskClass}`}
            >
              {kpiData.compliance.rate}%
            </span>
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                kpiData.compliance.direction === 'flat'
                  ? 'bg-[var(--surface-subtle)] text-slate-400'
                  : kpiData.compliance.direction === 'up'
                    ? 'bg-emerald-500/12 text-emerald-700'
                    : 'bg-red-500/12 text-red-700'
              }`}
            >
              {kpiData.compliance.direction === 'up' ? (
                <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
              ) : kpiData.compliance.direction === 'down' ? (
                <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />
              ) : (
                <Minus className="h-2.5 w-2.5" aria-hidden="true" />
              )}
              {kpiData.compliance.direction === 'flat'
                ? 'Stable'
                : `${kpiData.compliance.direction === 'up' ? '+' : '-'}${kpiData.compliance.deltaPts} pts`}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
            <span className="truncate">
              {kpiData.compliance.compliantCount}/{kpiData.compliance.evaluatedCount} à temps
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* =====================================================================
          ZONE C — 3-Column Multi-Panel Cockpit (50% / 25% / 25%, flex-1 min-h-0)
          Independent internal scrollbars per column — zero global page scroll
         ===================================================================== */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
        {/* LEFT COLUMN (~50% = 6/12): « À traiter maintenant » */}
        <section
          aria-label="À traiter maintenant"
          data-tour="dashboard-action-queue"
          className="liquid-glass flex min-h-[280px] min-w-0 flex-col overflow-hidden rounded-2xl lg:col-span-6 lg:min-h-0"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-sm font-semibold tracking-tight text-slate-50">
                À faire maintenant
              </h2>
              <Badge
                variant={kpiData.overdueOps.length > 0 ? 'destructive' : actionQueue.length > 0 ? 'secondary' : 'success'}
                className="px-2 py-0.5 text-[11px] tabular-nums"
              >
                {actionQueue.length}
              </Badge>
              {statusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-500/20"
                  title="Retirer le filtre de statut"
                >
                  {statusFilter === 'overdue' ? 'En retard' : statusFilter === 'blocked' ? 'Bloqué' : 'En cours'} ×
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={drillDownToTasks}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
            >
              Tout voir
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </header>

          {/* Subtle positive confirmation strip when 0 overdue operations */}
          {kpiData.overdueOps.length === 0 && actionQueue.length > 0 && statusFilter !== 'overdue' && (
            <div className="flex shrink-0 items-center gap-2 border-b border-emerald-500/20 bg-emerald-500/[0.07] px-3.5 py-1.5 text-[11px] font-medium text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>Toutes les opérations sont dans les temps</span>
            </div>
          )}

          {/* Dedicated independent internal vertical scroll */}
          <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
            {actionQueue.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-slate-50">
                  {statusFilter === 'overdue' || kpiData.overdueOps.length === 0
                    ? 'Toutes les opérations sont dans les temps'
                    : 'Aucune opération sur ce filtre'}
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">
                  {statusFilter === 'overdue'
                    ? 'Aucun retard sur la période choisie.'
                    : hasActiveFilters
                      ? 'Effacez vos filtres pour voir toutes les opérations.'
                      : 'Cliquez sur « + Nouvelle opération » pour commencer.'}
                </p>
                {hasActiveFilters && (
                  <Button type="button" variant="outline" size="sm" className="mt-3" onClick={resetAllFilters}>
                    Réinitialiser les filtres
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[var(--surface-hairline)]">
                {actionQueue.map((obj) => {
                  const sla = evaluateObjectiveSla(obj, nowRefMs);
                  const overdue = isOverdueObjective(obj, nowRefMs);
                  const blocked = isBlockedObjective(obj);
                  const critical48 = isCritical48hObjective(obj, nowRefMs);
                  const flow = resolveDossierCategory(obj, workflowTemplates);
                  const stepSummary = getActiveStepSummary(obj);
                  const site = sites.find((s) => s.id === obj.siteId);
                  const assignee = users.find((u) => u.id === obj.assigneeId);
                  const launched = isObjectiveLaunched(obj.status);

                  const dotClass =
                    overdue || blocked
                      ? 'bg-red-500'
                      : sla.level === 'paused'
                        ? 'bg-blue-500'
                        : critical48 || sla.level === 'orange'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500';

                  const slaVariant: 'destructive' | 'warning' | 'default' | 'success' =
                    overdue || blocked
                      ? 'destructive'
                      : sla.level === 'paused'
                        ? 'default'
                        : critical48 || sla.level === 'orange'
                          ? 'warning'
                          : 'success';

                  const slaBadgeText = blocked
                    ? 'Bloqué'
                    : sla.level === 'paused'
                      ? sla.label
                      : overdue
                        ? sla.label
                        : critical48 || sla.level === 'orange'
                          ? sla.label
                          : 'Dans les temps';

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
                      className="group flex w-full cursor-pointer items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-subtle)]"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold text-slate-50 group-hover:text-emerald-700">
                              {obj.title}
                            </span>
                            <span
                              className={`hidden shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold sm:inline-flex ${getFlowBadgeClass(flow)}`}
                            >
                              {DOSSIER_FLOW_LABELS[flow]}
                            </span>
                            {launched && (
                              <span
                                className="shrink-0 text-slate-400"
                                title="Dossier engagé — flux verrouillé en sens unique"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-slate-400">
                            <span className="truncate font-medium text-slate-300">{stepSummary.label}</span>
                            {site && <span className="hidden shrink-0 xl:inline">· {site.name}</span>}
                            {assignee && <span className="hidden shrink-0 md:inline">· {assignee.name}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant={slaVariant} className="px-2 py-0.5 text-[10px] tabular-nums">
                          {slaBadgeText}
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[28px] h-7 px-2.5 text-[11px] font-semibold"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTaskId(obj.id);
                          }}
                        >
                          Ouvrir
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* CENTER COLUMN (~25% = 3/12): « Pilotage & Santé SLA » */}
        <section
          aria-label="Pilotage et santé SLA"
          data-tour="dashboard-sla-health"
          className="liquid-glass flex min-h-0 min-w-0 flex-col rounded-2xl lg:col-span-3"
        >
          <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center">
              <h2 className="truncate text-sm font-semibold tracking-tight text-slate-50">
                Suivi des délais
              </h2>
            </div>

            {isManager && (
              <button
                type="button"
                onClick={() => {
                  const activePeriod = DASHBOARD_PERIOD_OPTIONS.find((p) => p.id === dashboardPeriod)?.label;
                  void import('../lib/pdfGenerator').then(({ generateCOMEXReport }) => {
                    generateCOMEXReport(periodObjectives, sites, users, reportConfig, companyInfo, {
                      periodLabel: activePeriod,
                      comexConfig,
                      workflowTemplates
                    });
                  });
                }}
                title="Exporter le rapport PDF"
                aria-label="Exporter le rapport PDF"
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-blue-600"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </header>

          <div className="flex min-h-0 flex-1 flex-col justify-between gap-3.5 overflow-y-auto overflow-x-hidden rounded-b-2xl p-3.5 custom-scrollbar">
            {/* Block 1: Segmented Deadline Health Bar */}
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  État des délais
                </span>
                <span className={`text-xs font-semibold text-emerald-700 tabular-nums ${maskClass}`}>
                  {slaHealthBreakdown.onTimePct}% à l’heure
                </span>
              </div>

              <svg
                viewBox="0 0 100 10"
                preserveAspectRatio="none"
                role="img"
                aria-label={`Santé SLA : ${slaHealthBreakdown.onTime} dans les temps, ${slaHealthBreakdown.atRisk} à risque, ${slaHealthBreakdown.overdue} en retard`}
                className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
              >
                {slaHealthBreakdown.total === 0 ? (
                  <rect x="0" y="0" width="100" height="10" className="fill-emerald-500/35" />
                ) : (
                  <>
                    <rect
                      x="0"
                      y="0"
                      width={slaHealthBreakdown.svgSegments.onTimeW}
                      height="10"
                      className="fill-emerald-500"
                    />
                    <rect
                      x={slaHealthBreakdown.svgSegments.atRiskX}
                      y="0"
                      width={slaHealthBreakdown.svgSegments.atRiskW}
                      height="10"
                      className="fill-amber-500"
                    />
                    <rect
                      x={slaHealthBreakdown.svgSegments.overdueX}
                      y="0"
                      width={slaHealthBreakdown.svgSegments.overdueW}
                      height="10"
                      className="fill-red-500"
                    />
                    {slaHealthBreakdown.paused > 0 && (
                      <rect
                        x={slaHealthBreakdown.svgSegments.pausedX}
                        y="0"
                        width={slaHealthBreakdown.svgSegments.pausedW}
                        height="10"
                        className="fill-blue-500"
                      />
                    )}
                  </>
                )}
              </svg>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setStatusFilter('active')}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors hover:bg-[var(--surface-subtle)]"
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    Dans les temps
                  </span>
                  <span className={`font-semibold text-slate-50 tabular-nums ${maskClass}`}>
                    {slaHealthBreakdown.onTime}{' '}
                    <span className="font-normal text-slate-400">({slaHealthBreakdown.onTimePct}%)</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsDeadlinesModalOpen(true)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors hover:bg-[var(--surface-subtle)]"
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                    Bientôt dues
                  </span>
                  <span className={`font-semibold text-amber-700 tabular-nums ${maskClass}`}>
                    {slaHealthBreakdown.atRisk}{' '}
                    <span className="font-normal text-slate-400">({slaHealthBreakdown.atRiskPct}%)</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'))}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors hover:bg-[var(--surface-subtle)] ${
                    statusFilter === 'overdue' ? 'bg-red-500/10' : ''
                  }`}
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
                    En retard
                  </span>
                  <span className={`font-semibold text-red-600 tabular-nums ${maskClass}`}>
                    {slaHealthBreakdown.overdue}{' '}
                    <span className="font-normal text-slate-400">({slaHealthBreakdown.overduePct}%)</span>
                  </span>
                </button>

                {slaHealthBreakdown.paused > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsPerformanceModalOpen(true)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <span className="flex items-center gap-2 text-slate-200">
                      <span className="h-2 w-2 rounded-full bg-blue-500" aria-hidden="true" />
                      En attente externe
                    </span>
                    <span className={`font-semibold text-blue-600 tabular-nums ${maskClass}`}>
                      {slaHealthBreakdown.paused}{' '}
                      <span className="font-normal text-slate-400">({slaHealthBreakdown.pausedPct}%)</span>
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="h-px bg-[var(--surface-hairline)]" />

            {/* Block 2: Horizontal Distribution by Business Flow (clickable filter) */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Répartition par type
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {kpiData.activeOps.length} en cours
                </span>
              </div>

              <div className="space-y-2">
                {flowBreakdown.map((item) => {
                  const isActiveFlow = dossierTypeFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setDossierTypeFilter((prev) => (prev === item.key ? 'all' : item.key))
                      }
                      className={`block w-full cursor-pointer rounded-xl px-2 py-1.5 text-left transition-colors ${
                        isActiveFlow
                          ? 'bg-emerald-500/10 ring-1 ring-emerald-500/30'
                          : 'hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-1.5 truncate font-medium text-slate-200">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`} aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className={`shrink-0 font-semibold text-slate-50 tabular-nums ${maskClass}`}>
                          {item.count} <span className="font-normal text-slate-400">({item.pct}%)</span>
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 100 6"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                        className="h-1.5 w-full overflow-hidden rounded-full"
                      >
                        <rect x="0" y="0" width="100" height="6" rx="3" className="fill-slate-800" />
                        <rect
                          x="0"
                          y="0"
                          width={item.pct}
                          height="6"
                          rx="3"
                          className={item.fillClass}
                        />
                      </svg>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Block 3: Compact Executive Footer Strip (Committed Volume + Third-party Pauses -> XL Modal) */}
            <button
              type="button"
              onClick={() => setIsPerformanceModalOpen(true)}
              className="liquid-surface group flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:border-[var(--surface-hairline-strong)]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Wallet className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                  <span>Montant total engagé</span>
                </div>
                <p className={`mt-0.5 truncate text-xs font-semibold text-slate-50 tabular-nums ${maskClass}`}>
                  {kpiData.procurementSnapshot.currencies.length > 0
                    ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(
                        kpiData.procurementSnapshot.currencies[0].amount
                      )} ${kpiData.procurementSnapshot.currencies[0].currency}`
                    : 'Aucun montant renseigné'}
                </p>
                {kpiData.procurementSnapshot.pausedCount > 0 && (
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] font-medium text-blue-600 tabular-nums">
                    <PauseCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    En attente externe : {kpiData.procurementSnapshot.pausedCount}
                  </p>
                )}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN (~25% = 3/12): « Dernières activités » */}
        <section
          aria-label="Dernières activités"
          data-tour="dashboard-activity-feed"
          className="liquid-glass flex min-h-[240px] min-w-0 flex-col overflow-hidden rounded-2xl lg:col-span-3 lg:min-h-0"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2.5">
            <h2 className="truncate text-sm font-semibold tracking-tight text-slate-50">
              Dernières activités
            </h2>
            <Badge variant="secondary" className="px-2 py-0.5 text-[10px] tabular-nums">
              {activityFeed.length}
            </Badge>
          </header>

          {/* Independent internal vertical scroll */}
          <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
            {activityFeed.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
                <History className="mb-2 h-7 w-7 text-slate-400/60" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-200">Aucune activité récente</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Les créations, validations et alertes apparaîtront ici en temps réel.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--surface-hairline)]">
                {activityFeed.map((item) => {
                  const relativeTime = formatDistanceToNow(new Date(item.timestamp), {
                    addSuffix: true,
                    locale: fr
                  });

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedTaskId(item.objectiveId)}
                      className="group flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
                    >
                      {renderActivityIcon(item.tone, item.actionLabel)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="truncate text-[11px] font-semibold text-slate-50 group-hover:text-emerald-700">
                            {item.actionLabel}
                          </span>
                          <span className="shrink-0 whitespace-nowrap text-[10px] text-slate-400 tabular-nums">
                            {relativeTime}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-200">{item.objectiveTitle}</p>
                        <p className="mt-0.5 truncate text-[10px] text-slate-400">
                          {item.actorName} · {item.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* =====================================================================
          XL FULL-SCREEN MODALS & CRITICAL IRREVERSIBLE CONFIRMATIONS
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

      <CriticalDeadlinesModal
        isOpen={isDeadlinesModalOpen}
        onClose={() => setIsDeadlinesModalOpen(false)}
        critical48hList={kpiData.critical48hOps}
        overdueList={kpiData.overdueOps}
        nowMs={nowRefMs}
        canEdit={canEdit}
        onOpenTask={(id) => setSelectedTaskId(id)}
        onRequestCloseTask={handleRequestQuickComplete}
      />

      <PerformanceAnalyticsModal
        isOpen={isPerformanceModalOpen}
        onClose={() => setIsPerformanceModalOpen(false)}
        isManager={isManager}
        privacyMode={privacyMode}
        procurementSnapshot={kpiData.procurementSnapshot}
        onExportComexPdf={() => {
          const activePeriod = DASHBOARD_PERIOD_OPTIONS.find((p) => p.id === dashboardPeriod)?.label;
          void import('../lib/pdfGenerator').then(({ generateCOMEXReport }) => {
            generateCOMEXReport(periodObjectives, sites, users, reportConfig, companyInfo, {
              periodLabel: activePeriod,
              comexConfig,
              workflowTemplates
            });
          });
        }}
      />

      <ConfirmDialog
        isOpen={!!taskToComplete}
        onClose={() => setTaskToComplete(null)}
        onConfirm={handleConfirmQuickComplete}
        title="Terminer cette opération ?"
        description={
          taskToComplete
            ? `« ${taskToComplete.title} » passera en Terminé et ne pourra plus être modifiée.`
            : undefined
        }
        variant="warning"
        requireCheckboxLabel="Je confirme vouloir terminer cette opération."
        confirmLabel="Terminer"
      />
    </div>
  );
}
