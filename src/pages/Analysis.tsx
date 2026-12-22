import React, { useState, useMemo } from 'react';
import { useStore } from '../store/useStore';
import {
  BarChart3,
  Plus,
  Search,
  Calendar,
  FileText,
  ChevronRight,
  Trash2,
  Download,
  TrendingUp,
  TrendingDown,
  Minus,
  Table2,
  Layers,
  PauseCircle,
  AlertTriangle
} from 'lucide-react';
import { ComparisonMatrixModule } from '../components/analysis/ComparisonMatrix';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { format, subDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useSearchParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import {
  evaluateStepSla,
  formatDurationCompact,
  resolveObjectiveScope
} from '../lib/slaUtils';
import { presentPdf } from '../lib/pdfUtils';
import type { Objective, WorkflowScope } from '../types';

type CompareWindow = '7d' | '30d' | '90d';
type SeriesKey = 'termines' | 'enCours' | 'validation' | 'bloques';

const SERIES_META: Array<{ key: SeriesKey; label: string; color: string }> = [
  { key: 'termines', label: 'Atteintes', color: '#10b981' },
  { key: 'enCours', label: 'En cours', color: '#3b82f6' },
  { key: 'validation', label: 'Validation', color: '#f59e0b' },
  { key: 'bloques', label: 'Bloqué / Retard', color: '#ef4444' }
];

function sanitizeCsvCell(val: string | number): string {
  const s = String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function summarizeObjectives(list: Objective[]) {
  const total = list.length;
  const termines = list.filter((o) => o.status === 'Terminé').length;
  const enCours = list.filter((o) => o.status === 'En cours' || o.status === 'Nouveau').length;
  const validation = list.filter((o) => o.status === 'En validation').length;
  const bloques = list.filter((o) => o.status === 'Bloqué' || o.status === 'En retard').length;
  const slaOk =
    total > 0
      ? Math.round((list.filter((o) => o.healthStatus === 'Stable').length / total) * 100)
      : 100;
  const completionRate = total > 0 ? Math.round((termines / total) * 100) : 0;
  return { total, termines, enCours, validation, bloques, slaOk, completionRate };
}

export default function Analysis() {
  const {
    comparisonMatrices,
    deleteComparisonMatrix,
    objectives,
    sites,
    workflowTemplates,
    currentUser,
    getScope,
    privacyMode,
    reportConfig,
    companyInfo,
    analysisSettings,
    showToast
  } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialHasMatrixParam = Boolean(searchParams.get('id') || searchParams.get('new') === 'true');
  const [activeTab, setActiveTab] = useState<'analytics' | 'matrices'>(initialHasMatrixParam ? 'matrices' : 'analytics');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMatrixId, setSelectedMatrixId] = useState<string | null>(searchParams.get('id'));
  const [isCreating, setIsCreating] = useState(searchParams.get('new') === 'true');
  const [matrixToDelete, setMatrixToDelete] = useState<string | null>(null);

  // Persistent Analytical Filters
  const [compareWindow, setCompareWindow] = useState<CompareWindow>(analysisSettings?.defaultCompareWindow || '30d');
  const [siteFilter, setSiteFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | WorkflowScope>('all');
  const [nowRefMs] = useState(() => Date.now());
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    termines: true,
    enCours: true,
    validation: true,
    bloques: true
  });

  const userScope = getScope(currentUser);
  const visibleSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const daysSpan = compareWindow === '7d' ? 7 : compareWindow === '90d' ? 90 : 30;

  const scopedObjectives = useMemo(() => {
    return (objectives || []).filter((o) => {
      if (o.type === 'Consultation Fournisseur') return false;
      if (!canViewObjective(o, currentUser, userScope)) return false;
      if (siteFilter !== 'all' && o.siteId !== siteFilter) return false;
      if (priorityFilter !== 'all' && o.priority !== priorityFilter) return false;
      if (scopeFilter !== 'all' && resolveObjectiveScope(o, workflowTemplates) !== scopeFilter) return false;
      return true;
    });
  }, [objectives, currentUser, userScope, siteFilter, priorityFilter, scopeFilter, workflowTemplates]);

  // Period N vs Period N-1 split
  const { periodN, periodPrev } = useMemo(() => {
    const now = new Date(nowRefMs);
    const startN = subDays(now, daysSpan);
    const startPrev = subDays(startN, daysSpan);

    const n = scopedObjectives.filter((o) => new Date(o.createdAt || o.startDate) >= startN);
    const prev = scopedObjectives.filter((o) => {
      const d = new Date(o.createdAt || o.startDate);
      return d >= startPrev && d < startN;
    });

    // If database records are older than window, gracefully include all scoped in N so charts are immediately informative
    return {
      periodN: n.length > 0 ? n : scopedObjectives,
      periodPrev: prev
    };
  }, [scopedObjectives, daysSpan, nowRefMs]);

  // Bottlenecks by workflow unit category (Demande, Sourcing, Conformité, Douane/Logistique, Finance…)
  const categoryBottlenecks = useMemo(() => {
    const buckets = new Map<
      string,
      { category: string; retards: number; vigilance: number; attenteTiers: number; total: number }
    >();
    for (const op of periodN) {
      const steps =
        op.blocks && op.blocks.length > 0 ? op.blocks.flatMap((b) => b.tasks || []) : op.workflow || [];
      for (const step of steps) {
        const cat = step.category || step.type || 'Général';
        const entry = buckets.get(cat) || { category: cat, retards: 0, vigilance: 0, attenteTiers: 0, total: 0 };
        entry.total += 1;
        const evalSla = evaluateStepSla(step, nowRefMs);
        if (evalSla.level === 'red' || step.status === 'Bloqué') entry.retards += 1;
        else if (evalSla.level === 'orange') entry.vigilance += 1;
        else if (evalSla.level === 'paused') entry.attenteTiers += 1;
        buckets.set(cat, entry);
      }
    }
    return Array.from(buckets.values())
      .sort(
        (a, b) =>
          b.retards + b.vigilance + b.attenteTiers - (a.retards + a.vigilance + a.attenteTiers) ||
          b.total - a.total
      )
      .slice(0, 7);
  }, [periodN, nowRefMs]);

  // Frozen SLA time by external third party + Achats Locaux vs COMEX breakdown
  const procurementAnalytics = useMemo(() => {
    const thirdParty: Record<'Banque' | 'Douane' | 'Fournisseur', { pausedMs: number; stepCount: number }> = {
      Banque: { pausedMs: 0, stepCount: 0 },
      Douane: { pausedMs: 0, stepCount: 0 },
      Fournisseur: { pausedMs: 0, stepCount: 0 }
    };
    const scopeCounts: Record<WorkflowScope, number> = {
      'ACHATS LOCAUX': 0,
      COMEX: 0,
      TRANSVERSAL: 0
    };

    for (const op of periodN) {
      const scope = resolveObjectiveScope(op, workflowTemplates);
      scopeCounts[scope] = (scopeCounts[scope] || 0) + 1;
      const steps =
        op.blocks && op.blocks.length > 0 ? op.blocks.flatMap((b) => b.tasks || []) : op.workflow || [];
      for (const step of steps) {
        let pausedMs = step.slaPausedTotalMs || 0;
        if (step.status === 'En attente tiers' && step.slaPausedAt) {
          const started = new Date(step.slaPausedAt).getTime();
          if (Number.isFinite(started)) pausedMs += Math.max(0, nowRefMs - started);
        }
        if (pausedMs > 0 || step.status === 'En attente tiers') {
          const party = step.waitingThirdParty || 'Fournisseur';
          thirdParty[party].pausedMs += pausedMs;
          thirdParty[party].stepCount += 1;
        }
      }
    }

    const totalScope = Math.max(1, periodN.length);
    const snap = (count: number) => Math.round((Math.min(100, Math.round((count / totalScope) * 100)) / 5)) * 5;

    return {
      thirdParty,
      totalFrozenMs: thirdParty.Banque.pausedMs + thirdParty.Douane.pausedMs + thirdParty.Fournisseur.pausedMs,
      scopes: [
        { key: 'ACHATS LOCAUX' as const, label: 'Achats Locaux', count: scopeCounts['ACHATS LOCAUX'], pctStep: snap(scopeCounts['ACHATS LOCAUX']), color: 'bg-emerald-500' },
        { key: 'COMEX' as const, label: 'COMEX (Import / Export)', count: scopeCounts.COMEX, pctStep: snap(scopeCounts.COMEX), color: 'bg-blue-500' },
        { key: 'TRANSVERSAL' as const, label: 'Transversal (KYC / Litiges)', count: scopeCounts.TRANSVERSAL, pctStep: snap(scopeCounts.TRANSVERSAL), color: 'bg-amber-500' }
      ]
    };
  }, [periodN, workflowTemplates, nowRefMs]);

  const kpiN = useMemo(() => summarizeObjectives(periodN), [periodN]);
  const kpiPrev = useMemo(() => summarizeObjectives(periodPrev), [periodPrev]);

  const compareChartData = useMemo(
    () => [
      {
        period: `Période N (${daysSpan}j)`,
        termines: kpiN.termines,
        enCours: kpiN.enCours,
        validation: kpiN.validation,
        bloques: kpiN.bloques
      },
      {
        period: `Période N-1`,
        termines: kpiPrev.termines,
        enCours: kpiPrev.enCours,
        validation: kpiPrev.validation,
        bloques: kpiPrev.bloques
      }
    ],
    [kpiN, kpiPrev, daysSpan]
  );

  // Per-site synthesis table & chart
  const siteSynthesis = useMemo(() => {
    return visibleSites
      .filter((s) => siteFilter === 'all' || s.id === siteFilter)
      .map((site) => {
        const curr = summarizeObjectives(periodN.filter((o) => o.siteId === site.id));
        const prev = summarizeObjectives(periodPrev.filter((o) => o.siteId === site.id));
        const absDiff = curr.total - prev.total;
        const relDiff = prev.total > 0 ? Math.round((absDiff / prev.total) * 100) : curr.total > 0 ? 100 : 0;
        return {
          id: site.id,
          name: site.name,
          shortName: site.name.length > 14 ? `${site.name.slice(0, 14)}…` : site.name,
          ...curr,
          prevTotal: prev.total,
          absDiff,
          relDiff
        };
      });
  }, [visibleSites, siteFilter, periodN, periodPrev]);

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExportCsv = () => {
    const header = ['Site', 'Volume N', 'Volume N-1', 'Écart abs.', 'Écart %', 'Atteintes', 'Taux clôture %', 'Santé SLA %'];
    const lines = [
      header.map(sanitizeCsvCell).join(','),
      ...siteSynthesis.map((r) =>
        [r.name, r.total, r.prevTotal, r.absDiff, `${r.relDiff}%`, r.termines, `${r.completionRate}%`, `${r.slaOk}%`]
          .map(sanitizeCsvCell)
          .join(',')
      )
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `puma-analyses-${compareWindow}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast({ message: 'Synthèse analytique exportée en CSV', type: 'success' });
  };

  const handleExportPdf = () => {
    const doc = new jsPDF('p', 'mm', reportConfig?.pageSize || 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    if (reportConfig?.showHeader !== false) {
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageWidth, 38, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.text(`${companyInfo?.name || 'PUMA'} — Synthèse Analytique (N vs N-1)`, 16, 20);
      doc.setFontSize(9);
      doc.text(`Fenêtre : ${daysSpan} jours · Généré le ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 16, 30);
    }

    autoTable(doc, {
      startY: reportConfig?.showHeader !== false ? 46 : 20,
      head: [['Site', 'Volume N', 'Volume N-1', 'Écart', 'Clôture %', 'Santé SLA %']],
      body: siteSynthesis.map((r) => [
        r.name,
        String(r.total),
        String(r.prevTotal),
        `${r.absDiff >= 0 ? '+' : ''}${r.absDiff} (${r.relDiff >= 0 ? '+' : ''}${r.relDiff}%)`,
        `${r.completionRate}%`,
        `${r.slaOk}%`
      ]),
      theme: 'grid',
      headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 3.5 }
    });

    if (reportConfig?.showFooter !== false) {
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(reportConfig?.footerText || `Document confidentiel — ${companyInfo?.name || 'PUMA'}`, 16, pageHeight - 10);
    }

    presentPdf(
      doc,
      `puma-analyses-${compareWindow}-${new Date().toISOString().slice(0, 10)}.pdf`,
      reportConfig?.openMode ?? 'new_tab'
    );
    showToast({ message: 'Rapport analytique PDF ouvert dans un nouvel onglet', type: 'success' });
  };

  const filteredMatrices = useMemo(() => {
    return comparisonMatrices.filter(
      (m) =>
        m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.taskId?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [comparisonMatrices, searchQuery]);

  const selectedMatrix = useMemo(() => {
    return comparisonMatrices.find((m) => m.id === selectedMatrixId);
  }, [comparisonMatrices, selectedMatrixId]);

  const handleCloseEditor = () => {
    setIsCreating(false);
    setSelectedMatrixId(null);
    setSearchParams({});
  };

  const isMatrixDrawerOpen = isCreating || Boolean(selectedMatrixId);

  const renderDeltaPill = (curr: number, prev: number, invertGood = false) => {
    const abs = curr - prev;
    const rel = prev > 0 ? Math.round((abs / prev) * 100) : curr > 0 ? 100 : 0;
    const good = abs === 0 ? null : invertGood ? abs < 0 : abs > 0;
    const cls =
      good === null
        ? 'bg-[var(--surface-subtle)] text-slate-400'
        : good
          ? 'bg-emerald-500/12 text-emerald-700'
          : 'bg-red-500/12 text-red-600';

    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${cls}`}>
        {abs > 0 ? (
          <TrendingUp className="h-3 w-3" aria-hidden="true" />
        ) : abs < 0 ? (
          <TrendingDown className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Minus className="h-3 w-3" aria-hidden="true" />
        )}
        {abs >= 0 ? `+${abs}` : abs} ({rel >= 0 ? `+${rel}%` : `${rel}%`})
      </span>
    );
  };

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Analyses & KPI</h1>
            <InfoTooltip
              title="Exploration analytique & Matrices"
              definition="Comparez vos performances N vs N-1 avec légendes interactives et créez des matrices pondérées multicritères."
              howTo="Cliquez sur les pastilles de légende pour masquer/afficher une série, ou exportez directement la vue filtrée en PDF ou CSV."
              impact="Transforme vos opérations terrain en indicateurs de pilotage fiables."
            />
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Comparaison N vs N-1, légendes interactives, synthèses tabulaires et matrices multicritères
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Mode Switcher */}
          <div className="liquid-pill inline-flex rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                activeTab === 'analytics'
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" /> Exploration KPI
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('matrices')}
              className={`flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                activeTab === 'matrices'
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" /> Matrices ({comparisonMatrices.length})
            </button>
          </div>

          {activeTab === 'analytics' ? (
            <>
              <Button variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="h-4 w-4" aria-hidden="true" /> CSV
              </Button>
              <Button size="sm" onClick={handleExportPdf}>
                <FileText className="h-4 w-4" aria-hidden="true" /> Export PDF
              </Button>
            </>
          ) : (
            <div data-tour="analysis-new">
              <Button onClick={() => setIsCreating(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Nouvelle matrice
              </Button>
            </div>
          )}
        </div>
      </div>

      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Persistent Analytical Filter Bar */}
          <div className="liquid-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="liquid-pill inline-flex rounded-xl p-1" role="group" aria-label="Comparaison N vs N-1">
                {(
                  [
                    { id: '7d', label: '7 j vs N-1' },
                    { id: '30d', label: '30 j vs N-1' },
                    { id: '90d', label: '90 j vs N-1' }
                  ] as const
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setCompareWindow(w.id)}
                    className={`min-h-[34px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                      compareWindow === w.id
                        ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filtrer l'analyse par périmètre métier"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value as 'all' | WorkflowScope)}
                className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
              >
                <option value="all">Tous périmètres</option>
                <option value="ACHATS LOCAUX">Achats Locaux</option>
                <option value="COMEX">COMEX</option>
                <option value="TRANSVERSAL">Transversal</option>
              </select>

              <select
                aria-label="Filtrer l'analyse par site"
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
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
                aria-label="Filtrer l'analyse par priorité"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
              >
                <option value="all">Toutes priorités</option>
                <option value="Urgent">Urgent</option>
                <option value="Haute">Haute</option>
                <option value="Normale">Normale</option>
                <option value="Faible">Faible</option>
              </select>
            </div>

            {/* Interactive Series Toggle Legend */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Séries affichées">
              {SERIES_META.map((s) => {
                const active = visibleSeries[s.key];
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => toggleSeries(s.key)}
                    aria-pressed={active}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-all ${
                      active
                        ? 'border-[var(--surface-hairline-strong)] bg-[var(--surface-glass-strong)] text-slate-100'
                        : 'border-transparent bg-[var(--surface-subtle)] text-slate-400 opacity-50 line-through'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        s.key === 'termines'
                          ? 'bg-emerald-500'
                          : s.key === 'enCours'
                            ? 'bg-blue-500'
                            : s.key === 'validation'
                              ? 'bg-amber-500'
                              : 'bg-red-500'
                      }`}
                      aria-hidden="true"
                    />
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Comparative KPI Row (Absolute & Relative Variances) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-slate-400">Volume période N</p>
                <div className={`mt-2 text-3xl font-semibold text-slate-50 tabular-nums ${maskClass}`}>{kpiN.total}</div>
                <div className="mt-2">{renderDeltaPill(kpiN.total, kpiPrev.total)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-slate-400">Opérations atteintes</p>
                <div className={`mt-2 text-3xl font-semibold text-emerald-600 tabular-nums ${maskClass}`}>
                  {kpiN.termines}
                </div>
                <div className="mt-2">{renderDeltaPill(kpiN.termines, kpiPrev.termines)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-slate-400">Taux de santé SLA</p>
                <div className={`mt-2 text-3xl font-semibold text-blue-600 tabular-nums ${maskClass}`}>
                  {kpiN.slaOk}%
                </div>
                <div className="mt-2">{renderDeltaPill(kpiN.slaOk, kpiPrev.slaOk)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-slate-400">Bloquées / En retard</p>
                <div className={`mt-2 text-3xl font-semibold text-red-500 tabular-nums ${maskClass}`}>{kpiN.bloques}</div>
                <div className="mt-2">{renderDeltaPill(kpiN.bloques, kpiPrev.bloques, true)}</div>
              </CardContent>
            </Card>
          </div>

          {/* Clean Charts Row (Consistent Semantic Palette, Zero Heavy Grids) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader className="border-b border-[var(--surface-hairline)] pb-3.5">
                <CardTitle className="text-sm">Comparaison N vs N-1 par statut</CardTitle>
              </CardHeader>
              <CardContent className="h-[270px] pt-5">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compareChartData}>
                    <XAxis dataKey="period" stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} />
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
                    {SERIES_META.filter((s) => visibleSeries[s.key]).map((s) => (
                      <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[6, 6, 0, 0]} maxBarSize={28} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-[var(--surface-hairline)] pb-3.5">
                <CardTitle className="text-sm">Répartition par site (Période N)</CardTitle>
              </CardHeader>
              <CardContent className="h-[270px] pt-5">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={siteSynthesis}>
                    <XAxis dataKey="shortName" stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} />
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
                    {SERIES_META.filter((s) => visibleSeries[s.key]).map((s) => (
                      <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[6, 6, 0, 0]} maxBarSize={26} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Procurement & COMEX Deep-Dive Row: Bottlenecks by Category + Frozen SLA Time & Scope Mix */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader className="border-b border-[var(--surface-hairline)] pb-3.5">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  Goulots d’étranglement par catégorie d’étape
                </CardTitle>
              </CardHeader>
              <CardContent className="h-[260px] pt-5">
                {categoryBottlenecks.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    Aucune unité opérationnelle sur la période sélectionnée.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categoryBottlenecks}>
                      <XAxis dataKey="category" stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} />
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
                      <Bar dataKey="retards" name="Retard / Bloqué" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={24} />
                      <Bar dataKey="vigilance" name="Vigilance ≤ 25%" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={24} />
                      <Bar dataKey="attenteTiers" name="Attente tiers" fill="#38bdf8" radius={[6, 6, 0, 0]} maxBarSize={24} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-[var(--surface-hairline)] pb-3.5">
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <PauseCircle className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Temps gelé « En attente tiers » & Mix Périmètres
                  </span>
                  <Badge variant="outline" className="tabular-nums">
                    {procurementAnalytics.totalFrozenMs > 0
                      ? `${formatDurationCompact(procurementAnalytics.totalFrozenMs)} gelées`
                      : '0h gelées'}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5 pt-5">
                <div className="grid grid-cols-3 gap-3">
                  {(['Banque', 'Douane', 'Fournisseur'] as const).map((party) => {
                    const statsParty = procurementAnalytics.thirdParty[party];
                    return (
                      <div key={party} className="liquid-surface rounded-xl p-3 text-center">
                        <p className="text-[11px] font-semibold text-slate-400">{party}</p>
                        <p className={`mt-1 text-lg font-semibold text-blue-600 tabular-nums ${maskClass}`}>
                          {statsParty.pausedMs > 0 ? formatDurationCompact(statsParty.pausedMs) : '0h'}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                          {statsParty.stepCount} étape{statsParty.stepCount > 1 ? 's' : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2.5 border-t border-[var(--surface-hairline)] pt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Répartition Achats Locaux vs COMEX (Période N)
                  </p>
                  {procurementAnalytics.scopes.map((row) => (
                    <div key={row.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">{row.label}</span>
                        <span className={`font-semibold text-slate-50 tabular-nums ${maskClass}`}>
                          {row.count} dossier{row.count > 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div className={`h-full rounded-full ${row.color} w-p-${row.pctStep}`} />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Detailed Synthesis Table */}
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3.5">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Table2 className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Synthèse détaillée par site
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Site</th>
                      <th className="px-5 py-3 text-right font-semibold">Volume N</th>
                      <th className="px-5 py-3 text-right font-semibold">Volume N-1</th>
                      <th className="px-5 py-3 text-right font-semibold">Écart</th>
                      <th className="px-5 py-3 text-right font-semibold">Clôture</th>
                      <th className="px-5 py-3 text-right font-semibold">Santé SLA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--surface-hairline)]">
                    {siteSynthesis.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                          Aucune donnée sur les critères sélectionnés.
                        </td>
                      </tr>
                    ) : (
                      siteSynthesis.map((row) => (
                        <tr key={row.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                          <td className="px-5 py-3.5 font-semibold text-slate-100">{row.name}</td>
                          <td className={`px-5 py-3.5 text-right font-semibold text-slate-50 tabular-nums ${maskClass}`}>
                            {row.total}
                          </td>
                          <td className={`px-5 py-3.5 text-right text-slate-400 tabular-nums ${maskClass}`}>
                            {row.prevTotal}
                          </td>
                          <td className="px-5 py-3.5 text-right">{renderDeltaPill(row.total, row.prevTotal)}</td>
                          <td className={`px-5 py-3.5 text-right font-semibold text-emerald-600 tabular-nums ${maskClass}`}>
                            {row.completionRate}%
                          </td>
                          <td className={`px-5 py-3.5 text-right font-semibold text-blue-600 tabular-nums ${maskClass}`}>
                            {row.slaOk}%
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'matrices' && (
        <div className="space-y-5">
          <div className="relative max-w-lg">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="Rechercher une matrice ou une opération liée…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="liquid-input h-11 w-full rounded-xl pl-10 pr-4 text-sm placeholder:text-slate-400"
            />
          </div>

          <div data-tour="analysis-grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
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
                  className="liquid-glass group cursor-pointer rounded-2xl p-5 transition-all hover:border-emerald-500/35"
                >
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
                      <BarChart3 className="h-5 w-5" aria-hidden="true" />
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

                  <h3 className="truncate text-base font-semibold text-slate-50">{matrix.title}</h3>
                  {matrix.productName && <p className="mt-0.5 truncate text-xs text-slate-400">{matrix.productName}</p>}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {linkedTask && <Badge variant="secondary">Lié : {linkedTask.title}</Badge>}
                    {winner && (
                      <Badge variant="success" className="tabular-nums">
                        Leader : {winner.name} ({winner.score}%)
                      </Badge>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--surface-hairline)] pt-3 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      {format(new Date(matrix.updatedAt), 'dd MMM yyyy', { locale: fr })}
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                </div>
              );
            })}

            {filteredMatrices.length === 0 && (
              <div className="liquid-glass col-span-full flex flex-col items-center justify-center rounded-2xl py-16 text-center">
                <BarChart3 className="mb-3 h-10 w-10 text-slate-400/50" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-100">Aucune matrice trouvée</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Utilisez « Nouvelle matrice » en haut à droite pour comparer plusieurs offres.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {isMatrixDrawerOpen && (
        <ComparisonMatrixModule
          key={selectedMatrixId || 'new-matrix'}
          isOpen={isMatrixDrawerOpen}
          taskId={searchParams.get('taskId') || undefined}
          initialMatrix={selectedMatrix}
          onClose={handleCloseEditor}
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
