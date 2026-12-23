import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format, subDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Minus,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { ComparisonMatrixModule } from '../components/analysis/ComparisonMatrix';
import { ProcurementComexAnalytics } from '../components/analysis/ProcurementComexAnalytics';
import {
  AnalysisDrilldownModal,
  type AnalysisDrilldownContext
} from '../components/analysis/AnalysisDrilldownModal';
import { AnalysisSkeleton } from '../components/analysis/AnalysisSkeleton';
import {
  ANALYSIS_PERIOD_OPTIONS,
  buildBlockingBreakdown,
  buildFlowComparison,
  buildSlaTimeSeries,
  buildSlowestCriticalPoints,
  computeAnalysisKpis,
  exportAnalysisToExcel,
  exportAnalysisToPdf,
  exportSelectionToCsv,
  extractAvailableDomains,
  resolveAnalysisWindow,
  splitObjectivesByWindow,
  type AnalysisPeriod,
  type KpiDelta,
  type SlaBucketState,
  type TimeSeriesBucket
} from '../components/analysis/analysisHelpers';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import {
  DOSSIER_FLOW_LABELS,
  matchesDossierFlowFilter,
  type DossierFlowFilter
} from '../components/dashboard/dashboardHelpers';
import { OPERATION_TYPE_OPTIONS } from '../components/operations/operationsHelpers';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import { canViewObjective } from '../lib/scope';
import { formatDurationCompact } from '../lib/slaUtils';

const SLA_SERIES_META: Array<{
  key: SlaBucketState;
  label: string;
  dotClass: string;
  fillClass: string;
}> = [
  { key: 'on_time', label: 'Dans les temps', dotClass: 'bg-emerald-500', fillClass: 'fill-emerald-500' },
  { key: 'at_risk', label: 'À risque', dotClass: 'bg-amber-500', fillClass: 'fill-amber-500' },
  { key: 'overdue', label: 'En retard', dotClass: 'bg-red-500', fillClass: 'fill-red-500' }
];

function renderDeltaBadge(delta: KpiDelta) {
  const cls =
    delta.direction === 'flat'
      ? 'bg-[var(--surface-subtle)] text-slate-400'
      : delta.isPositive
        ? 'bg-emerald-500/12 text-emerald-700'
        : 'bg-red-500/12 text-red-700';

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${cls}`}
    >
      {delta.direction === 'up' ? (
        <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
      ) : delta.direction === 'down' ? (
        <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />
      ) : (
        <Minus className="h-2.5 w-2.5" aria-hidden="true" />
      )}
      {delta.label}
    </span>
  );
}

export default function Analysis() {
  const {
    comparisonMatrices,
    deleteComparisonMatrix,
    objectives,
    sites,
    users,
    workflowTemplates,
    currentUser,
    getScope,
    privacyMode,
    reportConfig,
    companyInfo,
    analysisSettings,
    globalRules,
    searchQuery: globalSearchQuery,
    isInitialDataLoading,
    showToast
  } = useStore();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialHasMatrixParam = Boolean(searchParams.get('id') || searchParams.get('new') === 'true');

  const [activeTab, setActiveTab] = useState<'analytics' | 'procurement' | 'matrices'>(
    initialHasMatrixParam ? 'matrices' : 'analytics'
  );
  const [matrixSearchQuery, setMatrixSearchQuery] = useState('');
  const [selectedMatrixId, setSelectedMatrixId] = useState<string | null>(searchParams.get('id'));
  const [isCreatingMatrix, setIsCreatingMatrix] = useState(searchParams.get('new') === 'true');
  const [matrixToDelete, setMatrixToDelete] = useState<string | null>(null);

  // Zone A — Single-line cockpit filters
  const [period, setPeriod] = useState<AnalysisPeriod>(analysisSettings?.defaultCompareWindow || '30d');
  const [nowRefMs] = useState(() => Date.now());
  const [customStart, setCustomStart] = useState(() => format(subDays(new Date(), 29), 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [customPopoverOpen, setCustomPopoverOpen] = useState(false);

  const [flowFilter, setFlowFilter] = useState<DossierFlowFilter>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Interactive chart series highlight & hover tooltip state
  const [visibleSlaSeries, setVisibleSlaSeries] = useState<Record<SlaBucketState, boolean>>({
    on_time: true,
    at_risk: true,
    overdue: true
  });
  const [hoveredBucket, setHoveredBucket] = useState<TimeSeriesBucket | null>(null);

  // Zone D — XL Modals state (Zero side drawers)
  const [drilldownContext, setDrilldownContext] = useState<AnalysisDrilldownContext | null>(null);
  const [selectedOperationId, setSelectedOperationId] = useState<string | null>(null);

  // Smooth transition shimmer when switching period/filters
  const [filterPulse, setFilterPulse] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const customPopoverRef = useRef<HTMLDivElement>(null);

  const triggerFilterShimmer = () => {
    setFilterPulse(true);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setFilterPulse(false);
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Dismiss compact popovers cleanly on outside click or Escape
  useEffect(() => {
    if (!exportMenuOpen && !customPopoverOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
      if (customPopoverOpen && customPopoverRef.current && !customPopoverRef.current.contains(e.target as Node)) {
        setCustomPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setCustomPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen, customPopoverOpen]);

  const userScope = getScope(currentUser);
  const maskClass = privacyMode ? 'privacy-mask' : '';
  const healthyThreshold = globalRules?.slaHealthyThresholdPct ?? 80;

  const deferredGlobalSearch = useDeferredValue(globalSearchQuery || '');
  const isSearchStale = (globalSearchQuery || '') !== deferredGlobalSearch;
  const isUpdatingView = filterPulse || isSearchStale;

  // 1. RBAC-visible base pool (for domain options)
  const rbacObjectives = useMemo(() => {
    return (objectives || []).filter(
      (o) => o.type !== 'Consultation Fournisseur' && canViewObjective(o, currentUser, userScope)
    );
  }, [objectives, currentUser, userScope]);

  const availableDomains = useMemo(() => extractAvailableDomains(rbacObjectives), [rbacObjectives]);

  // 2. Filtered pool (Flow + Domain + Header Search)
  const filteredPool = useMemo(() => {
    const q = deferredGlobalSearch.trim().toLowerCase();
    const siteMap = new Map((sites || []).map((s) => [s.id, s.name.toLowerCase()]));
    const userMap = new Map((users || []).map((u) => [u.id, u.name.toLowerCase()]));

    return rbacObjectives.filter((o) => {
      if (!matchesDossierFlowFilter(o, flowFilter, workflowTemplates)) return false;
      if (domainFilter !== 'all' && o.department !== domainFilter) return false;
      if (q) {
        const hay = [
          o.title,
          o.internalReference || o.id,
          o.department,
          o.type,
          o.supplierName || '',
          siteMap.get(o.siteId) || '',
          userMap.get(o.assigneeId) || ''
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rbacObjectives, flowFilter, domainFilter, workflowTemplates, deferredGlobalSearch, sites, users]);

  // 3. Period window & N vs N-1 split
  const dateWindow = useMemo(
    () => resolveAnalysisWindow(period, customStart, customEnd, nowRefMs),
    [period, customStart, customEnd, nowRefMs]
  );

  const { periodN, periodPrev } = useMemo(
    () => splitObjectivesByWindow(filteredPool, dateWindow),
    [filteredPool, dateWindow]
  );

  // 4. Zone B KPIs & Zone C 4 analytical panels
  const kpis = useMemo(() => computeAnalysisKpis(periodN, periodPrev, nowRefMs), [periodN, periodPrev, nowRefMs]);
  const timeSeries = useMemo(
    () => buildSlaTimeSeries(periodN, period, dateWindow, nowRefMs),
    [periodN, period, dateWindow, nowRefMs]
  );
  const flowRows = useMemo(
    () => buildFlowComparison(periodN, workflowTemplates, nowRefMs),
    [periodN, workflowTemplates, nowRefMs]
  );
  const blockingRows = useMemo(() => buildBlockingBreakdown(periodN, nowRefMs), [periodN, nowRefMs]);
  const slowPoints = useMemo(() => buildSlowestCriticalPoints(periodN, nowRefMs), [periodN, nowRefMs]);

  const maxBucketTotal = useMemo(() => {
    const peak = Math.max(
      1,
      ...timeSeries.map(
        (b) =>
          (visibleSlaSeries.on_time ? b.onTime : 0) +
          (visibleSlaSeries.at_risk ? b.atRisk : 0) +
          (visibleSlaSeries.overdue ? b.overdue : 0)
      )
    );
    return peak;
  }, [timeSeries, visibleSlaSeries]);

  const hasActiveFilters =
    flowFilter !== 'all' || domainFilter !== 'all' || period === 'custom';

  const handleSelectPeriod = (next: AnalysisPeriod) => {
    if (next === 'custom') {
      setPeriod('custom');
      setCustomPopoverOpen(true);
      triggerFilterShimmer();
      return;
    }
    setCustomPopoverOpen(false);
    setPeriod(next);
    triggerFilterShimmer();
  };

  const handleSelectFlow = (next: DossierFlowFilter) => {
    setFlowFilter(next);
    triggerFilterShimmer();
  };

  const handleSelectDomain = (next: string) => {
    setDomainFilter(next);
    triggerFilterShimmer();
  };

  const handleResetFilters = () => {
    setFlowFilter('all');
    setDomainFilter('all');
    setPeriod(analysisSettings?.defaultCompareWindow || '30d');
    setCustomPopoverOpen(false);
    triggerFilterShimmer();
  };

  const toggleSlaSeries = (key: SlaBucketState) => {
    setVisibleSlaSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // Prevent turning off all 3 series simultaneously
      if (!next.on_time && !next.at_risk && !next.overdue) return prev;
      return next;
    });
  };

  // Consolidated single Export actions (CSV / Excel / PDF)
  const handleExportCsv = () => {
    setExportMenuOpen(false);
    exportSelectionToCsv(
      `puma-analyses-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
      periodN,
      sites || [],
      users || [],
      workflowTemplates || [],
      nowRefMs
    );
    showToast({ message: 'Analyse exportée en CSV', type: 'success' });
  };

  const handleExportExcel = () => {
    setExportMenuOpen(false);
    exportAnalysisToExcel(
      `puma-analyses-${period}-${new Date().toISOString().slice(0, 10)}.xls`,
      dateWindow.label,
      kpis,
      flowRows,
      periodN,
      sites || [],
      users || [],
      workflowTemplates || [],
      nowRefMs
    );
    showToast({ message: 'Classeur analytique exporté au format Excel (.xls)', type: 'success' });
  };

  const handleExportPdf = () => {
    setExportMenuOpen(false);
    const activeFilters: string[] = [];
    if (flowFilter !== 'all') {
      activeFilters.push(`Flux : ${DOSSIER_FLOW_LABELS[flowFilter]}`);
    }
    if (domainFilter !== 'all') {
      activeFilters.push(`Domaine : ${domainFilter}`);
    }
    exportAnalysisToPdf(
      `puma-analyses-${period}-${new Date().toISOString().slice(0, 10)}.pdf`,
      dateWindow.label,
      kpis,
      flowRows,
      blockingRows,
      slowPoints,
      reportConfig,
      companyInfo?.name || 'PUMA',
      companyInfo,
      { filterSummary: activeFilters.length > 0 ? activeFilters.join(' · ') : undefined }
    );
    showToast({
      message:
        reportConfig?.openMode === 'download'
          ? 'Rapport analytique PDF téléchargé'
          : 'Rapport analytique PDF ouvert dans un nouvel onglet',
      type: 'success'
    });
  };

  // Matrices tab helpers (preserved business logic)
  const filteredMatrices = useMemo(() => {
    const q = matrixSearchQuery.trim().toLowerCase();
    if (!q) return comparisonMatrices;
    return comparisonMatrices.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.productName || '').toLowerCase().includes(q) ||
        (m.taskId || '').toLowerCase().includes(q)
    );
  }, [comparisonMatrices, matrixSearchQuery]);

  const selectedMatrix = useMemo(
    () => comparisonMatrices.find((m) => m.id === selectedMatrixId),
    [comparisonMatrices, selectedMatrixId]
  );

  const handleCloseMatrixEditor = () => {
    setIsCreatingMatrix(false);
    setSelectedMatrixId(null);
    setSearchParams({});
  };

  const isMatrixModalOpen = isCreatingMatrix || Boolean(selectedMatrixId);

  if (isInitialDataLoading && (objectives || []).length === 0) {
    return <AnalysisSkeleton />;
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-150 lg:overflow-hidden">
      {/* =====================================================================
          ZONE A — Single-Line Analytical Control & Filter Bar (~52px)
          Zero duplicates: Period · Flow Pills · Domain · 1 Primary Export CTA
         ===================================================================== */}
      <section
        aria-label="Barre de pilotage et filtres analytiques"
        data-tour="analysis-toolbar"
        className="liquid-glass relative z-[15] flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-2xl px-2.5 py-2 lg:h-[52px] lg:flex-nowrap lg:py-0 2xl:gap-2 2xl:px-3.5"
      >
        {/* Left: Compact Mode Switcher + Compact Period Selector */}
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 2xl:gap-2">
          <div className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5" role="tablist" aria-label="Vue du module Analyses">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'analytics'}
              onClick={() => setActiveTab('analytics')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors 2xl:px-2.5 2xl:text-xs ${
                activeTab === 'analytics'
                  ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Analyses</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'procurement'}
              onClick={() => setActiveTab('procurement')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors 2xl:px-2.5 2xl:text-xs ${
                activeTab === 'procurement'
                  ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Achats & COMEX</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'matrices'}
              onClick={() => setActiveTab('matrices')}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors 2xl:px-2.5 2xl:text-xs ${
                activeTab === 'matrices'
                  ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-[var(--foreground)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Matrices</span>
              <span className="rounded-full bg-[var(--surface-subtle)] px-1 text-[10px] tabular-nums">
                {comparisonMatrices.length}
              </span>
            </button>
          </div>

          {(activeTab === 'analytics' || activeTab === 'procurement') && (
            <>
              <span className="hidden h-4 w-px shrink-0 bg-[var(--surface-hairline-strong)] sm:block" aria-hidden="true" />

              {/* Period selector: 7j / 30j / Trim. / Année / Perso. */}
              <div className="relative" ref={customPopoverRef}>
                <div
                  className="liquid-pill inline-flex shrink-0 items-center rounded-xl p-0.5"
                  role="group"
                  aria-label="Sélecteur de période"
                >
                  {ANALYSIS_PERIOD_OPTIONS.map((p) => {
                    const active = period === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={active}
                        title={p.fullLabel}
                        onClick={() => handleSelectPeriod(p.id)}
                        className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-1.5 text-[11px] font-medium transition-colors 2xl:px-2.5 2xl:text-xs ${
                          active
                            ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                            : 'text-slate-400 hover:text-[var(--foreground)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Custom Date Range Compact Popover (never expands Zone A height) */}
                {customPopoverOpen && (
                  <div
                    role="dialog"
                    aria-label="Période personnalisée"
                    className="liquid-glass-strong absolute left-0 top-full z-30 mt-2 w-72 rounded-2xl p-3.5 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150"
                  >
                    <p className="mb-2.5 text-xs font-semibold text-[var(--foreground)]">Plage de dates personnalisée</p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-[11px] text-slate-400">
                        <span>Du</span>
                        <input
                          type="date"
                          value={customStart}
                          onChange={(e) => {
                            setCustomStart(e.target.value);
                            setPeriod('custom');
                            triggerFilterShimmer();
                          }}
                          className="liquid-input h-8 w-full rounded-lg px-2 text-xs tabular-nums"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] text-slate-400">
                        <span>Au</span>
                        <input
                          type="date"
                          value={customEnd}
                          onChange={(e) => {
                            setCustomEnd(e.target.value);
                            setPeriod('custom');
                            triggerFilterShimmer();
                          }}
                          className="liquid-input h-8 w-full rounded-lg px-2 text-xs tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 min-h-[28px] px-3 text-xs"
                        onClick={() => setCustomPopoverOpen(false)}
                      >
                        Appliquer
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Center/Right: Inline Flow Pills + Domain + Single Primary CTA */}
        {activeTab === 'analytics' ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 lg:flex-nowrap">
            {/* Inline Flow Pills */}
            <div
              role="group"
              aria-label="Filtrer par type de flux"
              className="liquid-pill inline-flex min-w-0 items-center overflow-x-auto rounded-xl p-0.5 no-scrollbar"
            >
              {OPERATION_TYPE_OPTIONS.map((opt) => {
                const active = flowFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectFlow(opt.id)}
                    className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-1.5 text-[11px] font-medium transition-colors 2xl:px-2.5 2xl:text-xs ${
                      active
                        ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                        : 'text-slate-400 hover:text-[var(--foreground)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Category / Domain Compact Select */}
            <select
              aria-label="Filtrer par catégorie ou domaine"
              value={domainFilter}
              onChange={(e) => handleSelectDomain(e.target.value)}
              className="liquid-input h-8 max-w-[122px] shrink-0 cursor-pointer truncate rounded-xl px-2 text-[11px] font-medium 2xl:max-w-[165px] 2xl:px-2.5 2xl:text-xs"
            >
              <option value="all">Tous domaines</option>
              {availableDomains.map((dom) => (
                <option key={dom} value={dom}>
                  {dom}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-label="Réinitialiser les filtres analytiques"
                title="Réinitialiser les filtres"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-300 transition-colors hover:bg-[var(--surface-subtle-hover)] hover:text-[var(--foreground)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {/* Single Primary Export CTA with compact dropdown (CSV / Excel / PDF) */}
            <div className="relative shrink-0" ref={exportMenuRef}>
              <Button
                type="button"
                size="sm"
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                onClick={() => setExportMenuOpen((prev) => !prev)}
                className="h-8 min-h-[32px] gap-1 px-2.5 text-[11px] font-semibold 2xl:gap-1.5 2xl:px-3 2xl:text-xs"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exporter</span>
                <ChevronDown className="h-3 w-3 opacity-80" aria-hidden="true" />
              </Button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  aria-label="Options d'export analytique"
                  className="liquid-glass-strong absolute right-0 top-full z-30 mt-1.5 w-52 overflow-hidden rounded-2xl p-1.5 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportCsv}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Exporter en CSV</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportExcel}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    <span>Exporter en Excel (.xls)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportPdf}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <FileText className="h-3.5 w-3.5 text-violet-600" aria-hidden="true" />
                    <span>Rapport direction PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-end gap-2">
            <div className="relative w-full max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Rechercher une matrice…"
                value={matrixSearchQuery}
                onChange={(e) => setMatrixSearchQuery(e.target.value)}
                aria-label="Rechercher une matrice de comparaison"
                className="liquid-input h-8 w-full rounded-xl pl-8.5 pr-3 text-xs placeholder:text-slate-400"
              />
            </div>
            <div data-tour="analysis-new">
              <Button
                type="button"
                size="sm"
                className="h-8 min-h-[32px] px-3 text-xs font-semibold"
                onClick={() => setIsCreatingMatrix(true)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Nouvelle matrice
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* =====================================================================
          ANALYTICS COCKPIT VIEW (Zone B + Zone C — Zero Global Vertical Scroll)
         ===================================================================== */}
      {activeTab === 'analytics' && (
        <div
          className={`relative flex min-h-0 flex-1 flex-col gap-2.5 transition-opacity duration-150 ${
            isUpdatingView ? 'opacity-75' : 'opacity-100'
          }`}
        >
          {/* Smooth non-blocking shimmer indicator during filter/period updates */}
          {isUpdatingView && (
            <div
              aria-hidden="true"
              className="liquid-shimmer pointer-events-none absolute inset-x-2 top-0 z-10 h-0.5 rounded-full"
            />
          )}

          {/* =================================================================
              ZONE B — Compact Executive KPI Strip (5 cards on 1 line)
             ================================================================= */}
          <section
            aria-label="Indicateurs clés de performance SLA"
            data-tour="analysis-kpis"
            className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
          >
            {/* KPI 1: Dossiers traités / clôturés */}
            <button
              type="button"
              onClick={() =>
                setDrilldownContext({
                  title: 'Dossiers traités sur la période',
                  subtitle: `${kpis.closedCount} clôturés · ${kpis.activeCount} actifs`,
                  tone: 'blue',
                  objectiveIds: kpis.allObjectiveIds
                })
              }
              className="liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2 text-left"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-slate-400">Dossiers traités / clôturés</span>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-600">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className={`text-xl font-semibold leading-none tracking-tight text-[var(--foreground)] tabular-nums xl:text-2xl ${maskClass}`}>
                  {kpis.totalCount}
                </span>
                {renderDeltaBadge(kpis.volumeDelta)}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                <span className="truncate">
                  <strong className="font-semibold text-emerald-700">{kpis.closedCount}</strong> clôturés ·{' '}
                  {kpis.activeCount} actifs
                </span>
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </div>
            </button>

            {/* KPI 2: Respect du SLA (%) */}
            <button
              type="button"
              onClick={() =>
                setDrilldownContext({
                  title: 'Dossiers conformes au SLA',
                  subtitle:
                    kpis.slaCompliancePct !== null
                      ? `${kpis.slaCompliancePct}% dans les temps`
                      : 'Aucun dossier évalué',
                  tone: 'emerald',
                  objectiveIds: kpis.compliantObjectiveIds,
                  defaultSlaFilter: 'on_time'
                })
              }
              className="liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2 text-left"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-slate-400">Respect du SLA</span>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span
                  className={`text-xl font-semibold leading-none tracking-tight tabular-nums xl:text-2xl ${
                    kpis.slaCompliancePct === null
                      ? 'text-slate-400'
                      : kpis.slaCompliancePct >= healthyThreshold
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                  } ${maskClass}`}
                >
                  {kpis.slaCompliancePct !== null ? `${kpis.slaCompliancePct}%` : '—'}
                </span>
                {renderDeltaBadge(kpis.slaDelta)}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                <span className="truncate">
                  {kpis.slaCompliantCount}/{kpis.totalCount} dans les temps
                </span>
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </div>
            </button>

            {/* KPI 3: Temps moyen de cycle vs cible SLA */}
            <button
              type="button"
              onClick={() =>
                setDrilldownContext({
                  title: 'Analyse des temps de cycle',
                  subtitle: `Moyenne ${kpis.avgCycleLabel} vs cible ${kpis.targetSlaLabel}`,
                  tone: 'violet',
                  objectiveIds: kpis.allObjectiveIds,
                  sortBy: 'cycle_desc'
                })
              }
              className="liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2 text-left"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-slate-400">Temps moyen de cycle</span>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-500/12 text-violet-600">
                  <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className={`text-xl font-semibold leading-none tracking-tight text-[var(--foreground)] tabular-nums xl:text-2xl ${maskClass}`}>
                  {kpis.avgCycleLabel}
                </span>
                {renderDeltaBadge(kpis.cycleDelta)}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                <span className="truncate">
                  Cible{' '}
                  <strong className={kpis.isWithinCycleTarget ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                    {kpis.targetSlaLabel}
                  </strong>{' '}
                  · {kpis.cycleBasisLabel}
                </span>
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </div>
            </button>

            {/* KPI 4: Temps cumulé d'attente tiers */}
            <button
              type="button"
              onClick={() =>
                setDrilldownContext({
                  title: 'Dossiers impactés par une attente tiers',
                  subtitle: `${kpis.thirdPartyWaitLabel} gelées · ${kpis.thirdPartyStepsCount} étape(s)`,
                  tone: 'blue',
                  objectiveIds: kpis.thirdPartyObjectiveIds,
                  defaultSlaFilter: 'paused',
                  sortBy: 'pause_desc'
                })
              }
              className="liquid-glass liquid-card-interactive group flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2 text-left"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-slate-400">Attente tiers cumulée</span>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-blue-600">
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className={`text-xl font-semibold leading-none tracking-tight text-blue-600 tabular-nums xl:text-2xl ${maskClass}`}>
                  {kpis.thirdPartyWaitLabel}
                </span>
                {renderDeltaBadge(kpis.thirdPartyDelta)}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                <span className="truncate">
                  {kpis.thirdPartyObjectiveIds.length} dossier{kpis.thirdPartyObjectiveIds.length > 1 ? 's' : ''} ·{' '}
                  {kpis.thirdPartyStepsCount} pause{kpis.thirdPartyStepsCount > 1 ? 's' : ''}
                </span>
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </div>
            </button>

            {/* KPI 5: Taux de retard / goulots */}
            <button
              type="button"
              onClick={() =>
                setDrilldownContext({
                  title: 'Dossiers hors SLA & goulots actifs',
                  subtitle: `${kpis.delayedCount} dossier(s) · ${kpis.delayedPct}% du volume`,
                  tone: 'red',
                  objectiveIds: kpis.delayedObjectiveIds,
                  defaultSlaFilter: 'overdue'
                })
              }
              className={`liquid-glass liquid-card-interactive group col-span-2 flex cursor-pointer flex-col justify-between rounded-2xl px-3.5 py-2 text-left sm:col-span-1 ${
                kpis.delayedCount > 0 ? 'border-red-500/25' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-slate-400">Taux de retard / goulots</span>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                    kpis.delayedCount > 0 ? 'bg-red-500/12 text-red-600' : 'bg-emerald-500/12 text-emerald-600'
                  }`}
                >
                  {kpis.delayedCount > 0 ? (
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span
                  className={`text-xl font-semibold leading-none tracking-tight tabular-nums xl:text-2xl ${
                    kpis.delayedCount > 0 ? 'text-red-600' : 'text-emerald-600'
                  } ${maskClass}`}
                >
                  {kpis.delayedPct}%
                </span>
                {renderDeltaBadge(kpis.delayedDelta)}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                <span className="truncate">
                  {kpis.delayedCount} dossier{kpis.delayedCount > 1 ? 's' : ''} hors SLA
                </span>
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </div>
            </button>
          </section>

          {/* =================================================================
              ZONE C — 2x2 Analytical Multi-Panel Grid (flex-1 min-h-0)
              Zero global vertical scroll; internal scroll only inside dense lists
             ================================================================= */}
          <div
            data-tour="analysis-grid-panels"
            className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-2 lg:grid-rows-2"
          >
            {/* ---------------------------------------------------------------
                PANEL 1 — Respect SLA & Volume dans le temps (Strict-CSP SVG)
               --------------------------------------------------------------- */}
            <section
              aria-label="Respect SLA et volume dans le temps"
              className="liquid-glass relative flex min-h-[220px] min-w-0 flex-col rounded-2xl lg:min-h-0"
            >
              <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="truncate text-xs font-semibold tracking-tight text-[var(--foreground)] xl:text-sm">
                    Respect SLA & Volume dans le temps
                  </h2>
                  <InfoTooltip
                    title="Respect SLA & Volume"
                    definition="Répartition temporelle des dossiers Dans les temps, À risque et En retard sur la période active."
                    howTo="Cliquez sur une barre pour explorer en XL Modal les dossiers exacts de cette tranche, ou sur une pastille pour filtrer la série."
                    impact="Révèle immédiatement les pics de charge et les dérives SLA dans le temps."
                  />
                </div>

                {/* Compact integrated interactive legend */}
                <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Séries SLA affichées">
                  {SLA_SERIES_META.map((s) => {
                    const active = visibleSlaSeries[s.key];
                    return (
                      <button
                        key={s.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleSlaSeries(s.key)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-opacity ${
                          active
                            ? 'bg-[var(--surface-subtle)] text-[var(--foreground)]'
                            : 'bg-transparent text-slate-400 opacity-45 line-through'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${s.dotClass}`} aria-hidden="true" />
                        <span className="hidden sm:inline">{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              </header>

              <div
                className="relative flex min-h-0 flex-1 flex-col justify-end overflow-hidden rounded-b-2xl px-3.5 pb-2.5 pt-3"
                onMouseLeave={() => setHoveredBucket(null)}
              >
                {kpis.totalCount === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <BarChart3 className="mb-1.5 h-6 w-6 text-slate-400/50" aria-hidden="true" />
                    <p className="text-xs font-medium text-[var(--foreground)]">Aucune donnée sur cette période</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Élargissez la fenêtre temporelle ou réinitialisez vos filtres.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Crisp floating hover tooltip anchored inside chart canvas (never masks header) */}
                    {hoveredBucket && (
                      <div
                        role="status"
                        className="liquid-glass-strong pointer-events-none absolute right-3.5 top-2 z-20 rounded-xl px-2.5 py-1.5 text-[11px] shadow-md"
                      >
                        <p className="font-semibold text-[var(--foreground)]">{hoveredBucket.rangeLabel}</p>
                        <div className="mt-0.5 flex items-center gap-2.5 text-[10px] tabular-nums">
                          <span className="text-emerald-700">OK : {hoveredBucket.onTime}</span>
                          <span className="text-amber-700">Risque : {hoveredBucket.atRisk}</span>
                          <span className="text-red-600">Retard : {hoveredBucket.overdue}</span>
                          <span className="font-semibold text-[var(--foreground)]">
                            SLA {hoveredBucket.slaRate}%
                          </span>
                        </div>
                      </div>
                    )}

                    {/* 100% strict-CSP SVG Stacked Bar Chart + SLA compliance trend line */}
                    <svg
                      viewBox="0 0 480 164"
                      role="img"
                      aria-label={`Graphique Respect SLA et Volume (${dateWindow.label})`}
                      className="h-full max-h-[240px] w-full overflow-visible"
                    >
                      {/* Subtle horizontal guidelines */}
                      {[0, 0.5, 1].map((ratio) => {
                        const y = 132 - ratio * 108;
                        const val = Math.round(maxBucketTotal * ratio);
                        return (
                          <g key={ratio}>
                            <line
                              x1="28"
                              y1={y}
                              x2="468"
                              y2={y}
                              stroke="var(--surface-hairline)"
                              strokeDasharray={ratio === 0 ? undefined : '3 3'}
                            />
                            <text
                              x="22"
                              y={y + 3}
                              textAnchor="end"
                              className="fill-slate-400 text-[9px] tabular-nums"
                            >
                              {val}
                            </text>
                          </g>
                        );
                      })}

                      {/* Interactive stacked columns */}
                      {timeSeries.map((bucket, idx) => {
                        const chartWidth = 432;
                        const slotW = chartWidth / timeSeries.length;
                        const barW = Math.min(34, Math.max(14, slotW * 0.52));
                        const x = 32 + idx * slotW + (slotW - barW) / 2;
                        const chartBottom = 132;
                        const maxBarH = 108;

                        const onTimeVal = visibleSlaSeries.on_time ? bucket.onTime : 0;
                        const atRiskVal = visibleSlaSeries.at_risk ? bucket.atRisk : 0;
                        const overdueVal = visibleSlaSeries.overdue ? bucket.overdue : 0;

                        const hOnTime = (onTimeVal / maxBucketTotal) * maxBarH;
                        const hAtRisk = (atRiskVal / maxBucketTotal) * maxBarH;
                        const hOverdue = (overdueVal / maxBucketTotal) * maxBarH;

                        const yOnTime = chartBottom - hOnTime;
                        const yAtRisk = yOnTime - hAtRisk;
                        const yOverdue = yAtRisk - hOverdue;
                        const isHovered = hoveredBucket?.key === bucket.key;

                        return (
                          <g
                            key={bucket.key}
                            tabIndex={bucket.total > 0 ? 0 : -1}
                            role={bucket.total > 0 ? 'button' : undefined}
                            aria-label={`${bucket.rangeLabel} : ${bucket.total} dossiers (${bucket.overdue} en retard)`}
                            className={bucket.total > 0 ? 'cursor-pointer outline-none' : 'opacity-65'}
                            onMouseEnter={() => setHoveredBucket(bucket)}
                            onFocus={() => setHoveredBucket(bucket)}
                            onClick={() => {
                              if (bucket.total === 0) return;
                              setDrilldownContext({
                                title: `Volume & SLA — ${bucket.rangeLabel}`,
                                subtitle: `${bucket.onTime} dans les temps · ${bucket.atRisk} à risque · ${bucket.overdue} en retard`,
                                tone: bucket.overdue > 0 ? 'red' : 'emerald',
                                objectiveIds: bucket.objectiveIds
                              });
                            }}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && bucket.total > 0) {
                                e.preventDefault();
                                setDrilldownContext({
                                  title: `Volume & SLA — ${bucket.rangeLabel}`,
                                  subtitle: `${bucket.onTime} dans les temps · ${bucket.atRisk} à risque · ${bucket.overdue} en retard`,
                                  tone: bucket.overdue > 0 ? 'red' : 'emerald',
                                  objectiveIds: bucket.objectiveIds
                                });
                              }
                            }}
                          >
                            {/* Hover column backdrop */}
                            <rect
                              x={32 + idx * slotW + 2}
                              y={18}
                              width={Math.max(4, slotW - 4)}
                              height={114}
                              rx="6"
                              className={isHovered ? 'fill-slate-800/70 transition-colors' : 'fill-transparent'}
                            />

                            {/* Empty baseline tick */}
                            {bucket.total === 0 && (
                              <rect x={x} y={chartBottom - 3} width={barW} height={3} rx="1.5" className="fill-slate-700" />
                            )}

                            {hOnTime > 0 && (
                              <rect
                                x={x}
                                y={yOnTime}
                                width={barW}
                                height={hOnTime}
                                rx={hAtRisk === 0 && hOverdue === 0 ? 4 : 1}
                                className="fill-emerald-500 transition-opacity"
                              />
                            )}
                            {hAtRisk > 0 && (
                              <rect
                                x={x}
                                y={yAtRisk}
                                width={barW}
                                height={hAtRisk}
                                rx={hOverdue === 0 ? 4 : 1}
                                className="fill-amber-500 transition-opacity"
                              />
                            )}
                            {hOverdue > 0 && (
                              <rect
                                x={x}
                                y={yOverdue}
                                width={barW}
                                height={hOverdue}
                                rx="4"
                                className="fill-red-500 transition-opacity"
                              />
                            )}

                            {/* Value label on top of non-empty bar */}
                            {bucket.total > 0 && (
                              <text
                                x={x + barW / 2}
                                y={Math.max(14, yOverdue - 4)}
                                textAnchor="middle"
                                className="fill-slate-300 text-[9px] font-semibold tabular-nums"
                              >
                                {onTimeVal + atRiskVal + overdueVal}
                              </text>
                            )}

                            {/* X-axis bucket label */}
                            <text
                              x={x + barW / 2}
                              y={150}
                              textAnchor="middle"
                              className="fill-slate-400 text-[9.5px] font-medium capitalize"
                            >
                              {bucket.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </>
                )}
              </div>
            </section>

            {/* ---------------------------------------------------------------
                PANEL 2 — Répartition par type de flux & délai moyen
               --------------------------------------------------------------- */}
            <section
              aria-label="Répartition par type de flux et délai moyen"
              className="liquid-glass flex min-h-[220px] min-w-0 flex-col rounded-2xl lg:min-h-0"
            >
              <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="truncate text-xs font-semibold tracking-tight text-[var(--foreground)] xl:text-sm">
                    Répartition par type de flux & délai moyen
                  </h2>
                  <InfoTooltip
                    title="Comparatif des flux métier"
                    definition="Compare le volume, le délai moyen réel et la cible SLA entre Local Biens, Local Services, COMEX Import et Fast-Track."
                    howTo="Cliquez sur n'importe quel flux pour inspecter ses dossiers en XL Modal."
                    impact="Met en évidence les filières qui dépassent leur SLA moyen."
                  />
                </div>
                <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                  Cible moy. {kpis.targetSlaLabel}
                </span>
              </header>

              <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-y-auto rounded-b-2xl px-3.5 py-2.5 custom-scrollbar">
                {kpis.totalCount === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <Layers className="mb-1.5 h-6 w-6 text-slate-400/50" aria-hidden="true" />
                    <p className="text-xs font-medium text-[var(--foreground)]">Aucun flux actif sur cette période</p>
                  </div>
                ) : (
                  flowRows.map((row) => (
                    <button
                      key={row.category}
                      type="button"
                      disabled={row.count === 0}
                      onClick={() =>
                        setDrilldownContext({
                          title: `Flux ${row.label}`,
                          subtitle: `${row.count} dossier(s) · délai moy. ${row.avgCycleLabel} (cible ${row.targetSlaLabel})`,
                          tone: row.overdueCount > 0 ? 'amber' : 'emerald',
                          objectiveIds: row.objectiveIds
                        })
                      }
                      className={`group flex w-full flex-col gap-1.5 rounded-xl border border-transparent px-2.5 py-1.5 text-left transition-all ${
                        row.count > 0
                          ? 'cursor-pointer hover:border-[var(--surface-hairline-strong)] hover:bg-[var(--surface-subtle)]'
                          : 'cursor-default opacity-55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${row.dotClass}`} aria-hidden="true" />
                          <span className="truncate font-semibold text-[var(--foreground)] group-hover:text-emerald-700">
                            {row.label}
                          </span>
                          <span className={`shrink-0 text-[11px] text-slate-400 tabular-nums ${maskClass}`}>
                            {row.count} <span className="opacity-75">({row.sharePct}%)</span>
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 tabular-nums">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              row.count === 0
                                ? 'bg-[var(--surface-subtle)] text-slate-400'
                                : row.isWithinTarget
                                  ? 'bg-emerald-500/12 text-emerald-700'
                                  : 'bg-amber-500/14 text-amber-800'
                            }`}
                          >
                            {row.avgCycleLabel} / {row.targetSlaLabel}
                          </span>
                          {row.overdueCount > 0 && (
                            <span className="rounded-full bg-red-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              {row.overdueCount} ret.
                            </span>
                          )}
                          <ChevronRight
                            className="h-3.5 w-3.5 text-slate-400 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      {/* Strict-CSP horizontal proportion bar */}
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
                          width={row.count > 0 ? Math.max(4, row.sharePct) : 0}
                          height="6"
                          rx="3"
                          className={row.barClass}
                        />
                      </svg>
                    </button>
                  ))
                )}
              </div>
            </section>

            {/* ---------------------------------------------------------------
                PANEL 3 — Analyse des blocages & attentes tiers
               --------------------------------------------------------------- */}
            <section
              aria-label="Analyse des blocages et attentes tiers"
              className="liquid-glass flex min-h-[220px] min-w-0 flex-col rounded-2xl lg:min-h-0"
            >
              <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="truncate text-xs font-semibold tracking-tight text-[var(--foreground)] xl:text-sm">
                    Blocages & attentes tiers
                  </h2>
                  <InfoTooltip
                    title="Causes de pause SLA & blocages"
                    definition="Classe les principales causes de suspension ou de ralentissement SLA : Fournisseur, Banque, Douane et Validation interne."
                    howTo="Cliquez sur une cause pour explorer les dossiers impactés dans la XL Modal."
                    impact="Distingue le temps imputable aux tiers externes des goulots internes."
                  />
                </div>
                <Badge variant={kpis.totalThirdPartyWaitMs > 0 ? 'default' : 'secondary'} className="px-2 py-0.5 text-[10px] tabular-nums">
                  {kpis.totalThirdPartyWaitMs > 0
                    ? `${formatDurationCompact(kpis.totalThirdPartyWaitMs)} gelées`
                    : '0h gelées'}
                </Badge>
              </header>

              <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-y-auto rounded-b-2xl px-3.5 py-2.5 custom-scrollbar">
                {kpis.totalCount === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <PauseCircle className="mb-1.5 h-6 w-6 text-slate-400/50" aria-hidden="true" />
                    <p className="text-xs font-medium text-[var(--foreground)]">Aucune pause tiers sur cette période</p>
                  </div>
                ) : (
                  blockingRows.map((cause) => {
                    const hasImpact = cause.objectiveCount > 0 || cause.pausedMs > 0;
                    return (
                      <button
                        key={cause.key}
                        type="button"
                        disabled={!hasImpact}
                        onClick={() =>
                          setDrilldownContext({
                            title: `Cause de blocage / attente : ${cause.label}`,
                            subtitle: `${cause.objectiveCount} dossier(s) · ${cause.stepCount} étape(s) · ${cause.durationLabel}`,
                            tone: cause.key === 'validation' ? 'amber' : cause.key === 'technique' ? 'red' : 'blue',
                            objectiveIds: cause.objectiveIds,
                            sortBy: 'pause_desc'
                          })
                        }
                        className={`group flex w-full flex-col gap-1.5 rounded-xl border border-transparent px-2.5 py-1.5 text-left transition-all ${
                          hasImpact
                            ? 'cursor-pointer hover:border-[var(--surface-hairline-strong)] hover:bg-[var(--surface-subtle)]'
                            : 'cursor-default opacity-55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${cause.dotClass}`} aria-hidden="true" />
                            <span className="truncate font-semibold text-[var(--foreground)] group-hover:text-emerald-700">
                              {cause.label}
                            </span>
                            <span className="hidden truncate text-[10px] text-slate-400 xl:inline">
                              · {cause.subtitle}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
                            <span className={`font-semibold text-[var(--foreground)] ${maskClass}`}>
                              {cause.durationLabel}
                            </span>
                            <span className="text-slate-400">
                              {cause.objectiveCount} doss. ({cause.sharePct}%)
                            </span>
                            <ChevronRight
                              className="h-3.5 w-3.5 text-slate-400 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                              aria-hidden="true"
                            />
                          </div>
                        </div>

                        <svg
                          viewBox="0 0 100 5"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                          className="h-1.5 w-full overflow-hidden rounded-full"
                        >
                          <rect x="0" y="0" width="100" height="5" rx="2.5" className="fill-slate-800" />
                          <rect
                            x="0"
                            y="0"
                            width={hasImpact ? Math.max(4, cause.sharePct) : 0}
                            height="5"
                            rx="2.5"
                            className={cause.barClass}
                          />
                        </svg>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* ---------------------------------------------------------------
                PANEL 4 — Points critiques & micro-étapes les plus lentes
                Dedicated internal vertical scroll (overflow-y-auto)
               --------------------------------------------------------------- */}
            <section
              aria-label="Points critiques et micro-étapes les plus lentes"
              className="liquid-glass flex min-h-[220px] min-w-0 flex-col overflow-hidden rounded-2xl lg:min-h-0"
            >
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--surface-hairline)] px-3.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                  <h2 className="truncate text-xs font-semibold tracking-tight text-[var(--foreground)] xl:text-sm">
                    Points critiques & micro-étapes les plus lentes
                  </h2>
                </div>
                <Badge variant="secondary" className="shrink-0 px-2 py-0.5 text-[10px] tabular-nums">
                  {slowPoints.length} étape{slowPoints.length > 1 ? 's' : ''}
                </Badge>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
                {slowPoints.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                    <Clock className="mb-1.5 h-6 w-6 text-slate-400/50" aria-hidden="true" />
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      Aucun point critique détecté sur la période
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Les étapes et micro-étapes lentes apparaîtront automatiquement ici.
                    </p>
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-[var(--surface-hairline)] bg-[var(--card)]/95 text-[10px] uppercase tracking-wider text-slate-400 backdrop-blur-md">
                      <tr>
                        <th className="px-3.5 py-2 font-semibold">Étape / Micro-étape</th>
                        <th className="px-2 py-2 text-right font-semibold">Doss.</th>
                        <th className="px-2 py-2 text-right font-semibold">Moy. / SLA</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--surface-hairline)]">
                      {slowPoints.map((pt) => (
                        <tr
                          key={pt.key}
                          tabIndex={0}
                          role="button"
                          onClick={() =>
                            setDrilldownContext({
                              title: `Point critique : ${pt.title}`,
                              subtitle: `${pt.category} · ${pt.objectiveIds.length} dossier(s) · Moy. ${pt.avgDurationLabel} vs SLA ${pt.avgSlaLabel}`,
                              tone:
                                pt.severity === 'critical'
                                  ? 'red'
                                  : pt.severity === 'paused'
                                    ? 'blue'
                                    : pt.severity === 'warning'
                                      ? 'amber'
                                      : 'emerald',
                              objectiveIds: pt.objectiveIds,
                              highlightStepTitle: pt.title
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDrilldownContext({
                                title: `Point critique : ${pt.title}`,
                                subtitle: `${pt.category} · ${pt.objectiveIds.length} dossier(s)`,
                                tone: pt.severity === 'critical' ? 'red' : 'amber',
                                objectiveIds: pt.objectiveIds,
                                highlightStepTitle: pt.title
                              });
                            }
                          }}
                          className="group cursor-pointer transition-colors hover:bg-[var(--surface-subtle)] focus-visible:bg-[var(--surface-subtle)]"
                        >
                          <td className="max-w-[230px] px-3.5 py-2 align-middle">
                            <p className="truncate font-semibold text-[var(--foreground)] group-hover:text-emerald-700">
                              {pt.title}
                            </p>
                            <p className="truncate text-[10px] text-slate-400">
                              {pt.category}
                              {pt.sampleMicroStep ? ` · ${pt.sampleMicroStep}` : ''}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right font-semibold text-slate-300 tabular-nums">
                            {pt.objectiveIds.length}
                          </td>
                          <td className={`whitespace-nowrap px-2 py-2 text-right text-[11px] text-slate-300 tabular-nums ${maskClass}`}>
                            <span className="font-semibold text-[var(--foreground)]">{pt.avgDurationLabel}</span>
                            <span className="text-slate-400"> / {pt.avgSlaLabel}</span>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2 text-right">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                                pt.severity === 'critical'
                                  ? 'border-red-500/25 bg-red-500/12 text-red-700'
                                  : pt.severity === 'paused'
                                    ? 'border-blue-500/25 bg-blue-500/12 text-blue-700'
                                    : pt.severity === 'warning'
                                      ? 'border-amber-500/25 bg-amber-500/12 text-amber-800'
                                      : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700'
                              }`}
                            >
                              {pt.statusLabel}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {activeTab === 'procurement' && (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl pr-0.5 custom-scrollbar">
          <ProcurementComexAnalytics objectives={periodN} privacyMaskClass={maskClass} />
        </div>
      )}

      {/* =====================================================================
          MATRICES DE COMPARAISON TAB (Full-height internal scroll, zero page scroll)
         ===================================================================== */}
      {activeTab === 'matrices' && (
        <div
          data-tour="analysis-grid"
          className="min-h-0 flex-1 overflow-y-auto rounded-2xl pr-0.5 custom-scrollbar"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filteredMatrices.map((matrix) => {
              const linkedTask = objectives.find((o) => o.id === matrix.taskId);
              const winner = [...matrix.options].sort((a, b) => b.score - a.score)[0];
              return (
                <div
                  key={matrix.id}
                  onClick={() => setSelectedMatrixId(matrix.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMatrixId(matrix.id);
                    }
                  }}
                  className="liquid-glass liquid-card-interactive group cursor-pointer rounded-2xl p-4 transition-all hover:border-emerald-500/35"
                >
                  <div className="mb-2.5 flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
                      <BarChart3 className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMatrixToDelete(matrix.id);
                      }}
                      aria-label={`Supprimer l'analyse ${matrix.title}`}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 opacity-0 transition-all hover:bg-red-500/12 hover:text-red-500 group-hover:opacity-100"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <h3 className="truncate text-sm font-semibold text-[var(--foreground)]">{matrix.title}</h3>
                  {matrix.productName && (
                    <p className="mt-0.5 truncate text-xs text-slate-400">{matrix.productName}</p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {linkedTask && <Badge variant="secondary">Lié : {linkedTask.title}</Badge>}
                    {winner && (
                      <Badge variant="success" className="tabular-nums">
                        Leader : {winner.name} ({winner.score}%)
                      </Badge>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[var(--surface-hairline)] pt-2.5 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      {format(new Date(matrix.updatedAt), 'dd MMM yyyy', { locale: fr })}
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              );
            })}

            {filteredMatrices.length === 0 && (
              <div className="liquid-glass col-span-full flex flex-col items-center justify-center rounded-2xl py-16 text-center">
                <BarChart3 className="mb-3 h-10 w-10 text-slate-400/50" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[var(--foreground)]">Aucune matrice trouvée</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Utilisez « Nouvelle matrice » en haut à droite pour comparer plusieurs offres.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          ZONE D — XL Modals / Full-Screen Modals (Zero Drawers)
         ===================================================================== */}
      <AnalysisDrilldownModal
        context={drilldownContext}
        isOpen={Boolean(drilldownContext)}
        onClose={() => setDrilldownContext(null)}
        periodLabel={dateWindow.label}
        nowMs={nowRefMs}
        onOpenFullOperation={(taskId) => setSelectedOperationId(taskId)}
      />

      <OperationDetailsModal
        taskId={selectedOperationId}
        isOpen={Boolean(selectedOperationId)}
        onClose={() => setSelectedOperationId(null)}
      />

      {isMatrixModalOpen && (
        <ComparisonMatrixModule
          key={selectedMatrixId || 'new-matrix'}
          isOpen={isMatrixModalOpen}
          taskId={searchParams.get('taskId') || undefined}
          initialMatrix={selectedMatrix}
          onClose={handleCloseMatrixEditor}
        />
      )}

      <ConfirmDialog
        isOpen={!!matrixToDelete}
        onClose={() => setMatrixToDelete(null)}
        onConfirm={() => {
          if (matrixToDelete) {
            deleteComparisonMatrix(matrixToDelete);
            showToast({ message: 'Matrice supprimée', type: 'info' });
          }
        }}
        title="Supprimer cette matrice de comparaison ?"
        description="Cette action supprime définitivement le tableau comparatif, ses critères et ses scores."
        variant="destructive"
        requireCheckboxLabel="Je comprends que cette suppression est irréversible."
        confirmLabel="Supprimer définitivement"
      />
    </div>
  );
}
