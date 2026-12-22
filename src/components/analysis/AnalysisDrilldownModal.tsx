import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  History,
  ListChecks,
  Lock,
  PauseCircle,
  Search,
  ShieldAlert,
  User as UserIcon,
  X
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { useStore } from '../../store/useStore';
import {
  buildCompactOperationTimeline,
  computeOperationProgress,
  formatOperationSlaDisplay,
  getFlowBadgeMeta,
  sortOperations
} from '../operations/operationsHelpers';
import {
  getActiveStepSummary,
  getObjectiveSteps,
  HOUR_MS
} from '../dashboard/dashboardHelpers';
import { evaluateStepSla, formatDurationCompact } from '../../lib/slaUtils';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../../lib/workflowStateMachine';
import {
  classifyObjectiveSlaBucket,
  computeObjectiveThirdPartyWaitMs,
  exportSelectionToCsv,
  getObjectivePauseSummaryLabel
} from './analysisHelpers';
import type { Objective, WorkflowBlock } from '../../types';

export type DrilldownQuickFilter = 'all' | 'overdue' | 'at_risk' | 'paused' | 'on_time';

export interface AnalysisDrilldownContext {
  title: string;
  subtitle?: string;
  tone?: 'emerald' | 'blue' | 'amber' | 'red' | 'violet';
  objectiveIds: string[];
  defaultSlaFilter?: DrilldownQuickFilter;
  highlightStepTitle?: string;
  sortBy?: 'sla_urgency' | 'cycle_desc' | 'pause_desc';
}

interface AnalysisDrilldownModalProps {
  context: AnalysisDrilldownContext | null;
  isOpen: boolean;
  onClose: () => void;
  periodLabel: string;
  nowMs: number;
  onOpenFullOperation?: (taskId: string) => void;
}

const TONE_ICON_STYLES: Record<NonNullable<AnalysisDrilldownContext['tone']>, string> = {
  emerald: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600',
  blue: 'border-blue-500/30 bg-blue-500/12 text-blue-600',
  amber: 'border-amber-500/30 bg-amber-500/14 text-amber-700',
  red: 'border-red-500/30 bg-red-500/12 text-red-600',
  violet: 'border-violet-500/30 bg-violet-500/12 text-violet-600'
};

/**
 * Module 5 — Zone D: Drill-Down XL Full-Screen Modal (w-[95vw] max-w-7xl h-[92vh]).
 * Replaces all side drawers. Supports:
 *  - .liquid-scrim + backdrop-blur-md (z-[70], strictly below Help z-[115])
 *  - Sticky Header with exact tabular counter & quick inline filters
 *  - Independently scrollable table of matching dossiers
 *  - Internal navigation to full dossier & micro-steps view ("Retour à la liste d'analyse")
 *    with strict anti-backward workflow lock indicators & State-Driven SmartDrawers
 *  - Sticky Footer with "Fermer" & "Exporter cette sélection"
 */
export function AnalysisDrilldownModal(props: AnalysisDrilldownModalProps) {
  if (!props.isOpen || !props.context) return null;
  const resetKey = `${props.context.title}:${props.context.objectiveIds.join(',')}:${props.context.defaultSlaFilter || 'all'}`;
  return <AnalysisDrilldownModalContent key={resetKey} {...props} context={props.context} />;
}

function AnalysisDrilldownModalContent({
  context,
  onClose,
  periodLabel,
  nowMs,
  onOpenFullOperation
}: Omit<AnalysisDrilldownModalProps, 'context'> & { context: AnalysisDrilldownContext }) {
  const { objectives, sites, users, workflowTemplates, privacyMode, showToast } = useStore();

  const [quickFilter, setQuickFilter] = useState<DrilldownQuickFilter>(context.defaultSlaFilter || 'all');
  const [quickSearch, setQuickSearch] = useState('');
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);

  const maskClass = privacyMode ? 'privacy-mask' : '';
  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s])), [sites]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u])), [users]);

  const baseObjectives = useMemo(() => {
    const idSet = new Set(context.objectiveIds);
    const matched = (objectives || []).filter((o) => idSet.has(o.id));

    if (context.sortBy === 'pause_desc') {
      return [...matched].sort(
        (a, b) => computeObjectiveThirdPartyWaitMs(b, nowMs) - computeObjectiveThirdPartyWaitMs(a, nowMs)
      );
    }

    if (context.sortBy === 'cycle_desc') {
      const cycleHours = (o: Objective): number => {
        if (typeof o.totalTimeSpentMinutes === 'number' && o.totalTimeSpentMinutes > 0) {
          return o.totalTimeSpentMinutes / 60;
        }
        const startMs = new Date(o.createdAt || o.startDate).getTime();
        const endMs = o.completedAt ? new Date(o.completedAt).getTime() : nowMs;
        return Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, (endMs - startMs) / HOUR_MS) : 0;
      };
      return [...matched].sort((a, b) => cycleHours(b) - cycleHours(a));
    }

    return sortOperations(matched, 'sla_urgency', nowMs);
  }, [objectives, context.objectiveIds, context.sortBy, nowMs]);

  const filteredObjectives = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    return baseObjectives.filter((obj) => {
      if (quickFilter !== 'all') {
        const pausedMs = computeObjectiveThirdPartyWaitMs(obj, nowMs);
        const slaDisplay = formatOperationSlaDisplay(obj, nowMs);
        const bucket = classifyObjectiveSlaBucket(obj, nowMs);
        if (quickFilter === 'paused' && !slaDisplay.isPausedThirdParty && pausedMs <= 0) return false;
        if (quickFilter === 'overdue' && bucket !== 'overdue') return false;
        if (quickFilter === 'at_risk' && bucket !== 'at_risk') return false;
        if (quickFilter === 'on_time' && bucket !== 'on_time') return false;
      }

      if (q) {
        const hay = [
          obj.title,
          obj.internalReference || obj.id,
          obj.department,
          obj.type,
          obj.supplierName || '',
          siteMap.get(obj.siteId)?.name || '',
          userMap.get(obj.assigneeId)?.name || '',
          getActiveStepSummary(obj).label,
          getObjectivePauseSummaryLabel(obj, nowMs)
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [baseObjectives, quickFilter, quickSearch, nowMs, siteMap, userMap]);

  const selectedObjective = useMemo(
    () => (selectedObjectiveId ? baseObjectives.find((o) => o.id === selectedObjectiveId) || null : null),
    [baseObjectives, selectedObjectiveId]
  );

  const selectedBlocks: WorkflowBlock[] = useMemo(() => {
    if (!selectedObjective) return [];
    if (selectedObjective.blocks && selectedObjective.blocks.length > 0) return selectedObjective.blocks;
    if (selectedObjective.workflow && selectedObjective.workflow.length > 0) {
      return [
        {
          id: 'default-workflow-block',
          title: 'Étapes du processus',
          type: selectedObjective.workflow[0]?.type || 'Analyse',
          status: 'Active',
          order: 0,
          tasks: selectedObjective.workflow
        }
      ];
    }
    return [];
  }, [selectedObjective]);

  const selectedTimeline = useMemo(
    () => (selectedObjective ? buildCompactOperationTimeline(selectedObjective, users || []) : []),
    [selectedObjective, users]
  );

  const handleExportSelection = () => {
    const listToExport = selectedObjective ? [selectedObjective] : filteredObjectives;
    const slug = context.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 36);
    const filename = `puma-selection-${slug || 'analyse'}-${new Date().toISOString().slice(0, 10)}.csv`;
    exportSelectionToCsv(filename, listToExport, sites || [], users || [], workflowTemplates || [], nowMs);
    showToast({
      message: `${listToExport.length} dossier${listToExport.length > 1 ? 's' : ''} exporté${listToExport.length > 1 ? 's' : ''} en CSV`,
      type: 'success'
    });
  };

  const toneClass = TONE_ICON_STYLES[context.tone || 'emerald'];

  const renderDetailView = (obj: Objective) => {
    const flowMeta = getFlowBadgeMeta(obj, workflowTemplates);
    const progress = computeOperationProgress(obj);
    const slaDisplay = formatOperationSlaDisplay(obj, nowMs);
    const launched = isObjectiveLaunched(obj.status);
    const lockedTerminal = isObjectiveLockedTerminal(obj.status);
    const site = siteMap.get(obj.siteId);
    const assignee = userMap.get(obj.assigneeId);
    const manager = userMap.get(obj.managerId);
    const allSteps = getObjectiveSteps(obj);
    const totalPausedMs = computeObjectiveThirdPartyWaitMs(obj, nowMs);
    const pausedOrBlockedSteps = allSteps.filter(
      (s) => s.status === 'En attente tiers' || s.status === 'Bloqué' || (s.slaPausedTotalMs || 0) > 0
    );
    const highlightLower = (context.highlightStepTitle || '').toLowerCase();

    const startMs = new Date(obj.createdAt || obj.startDate).getTime();
    const endMs = obj.completedAt ? new Date(obj.completedAt).getTime() : nowMs;
    const elapsedMs = Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, endMs - startMs) : 0;

    return (
      <SmartDrawerGroup className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SmartDrawerToolbar
          leftSlot={
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-slate-300 tabular-nums">
                {obj.internalReference || `#${obj.id.slice(-6).toUpperCase()}`}
              </span>
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${flowMeta.className}`}>
                {flowMeta.label}
              </span>
              <Badge variant="outline" className="px-2 py-0.5 text-[10px]">
                {obj.status}
              </Badge>
              {launched && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass-strong)] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  {lockedTerminal ? 'Verrouillé définitif' : 'Flux sens unique verrouillé'}
                </span>
              )}
            </div>
          }
        />

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 custom-scrollbar">
          {/* Compact KPI Strip for inspected dossier */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="liquid-surface rounded-xl px-3.5 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Avancement</p>
              <p className="mt-1 text-base font-semibold text-[var(--foreground)] tabular-nums">
                {progress.pct}%{' '}
                <span className="text-xs font-normal text-slate-400">
                  ({progress.completedCount}/{progress.totalCount || 1})
                </span>
              </p>
            </div>
            <div className="liquid-surface rounded-xl px-3.5 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">État SLA</p>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${slaDisplay.badgeClass}`}
                >
                  {slaDisplay.label}
                </span>
              </div>
            </div>
            <div className="liquid-surface rounded-xl px-3.5 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Cycle écoulé / Cible</p>
              <p className={`mt-1 text-base font-semibold text-[var(--foreground)] tabular-nums ${maskClass}`}>
                {elapsedMs > 0 ? formatDurationCompact(elapsedMs) : '—'}{' '}
                <span className="text-xs font-normal text-slate-400">
                  / {obj.totalSlaHours ? formatDurationCompact(obj.totalSlaHours * HOUR_MS) : 'Standard'}
                </span>
              </p>
            </div>
            <div className="liquid-surface rounded-xl px-3.5 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Attente tiers cumulée</p>
              <p className={`mt-1 text-base font-semibold text-blue-600 tabular-nums ${maskClass}`}>
                {totalPausedMs > 0 ? formatDurationCompact(totalPausedMs) : '0h'}
              </p>
            </div>
          </div>

          {/* 1. Heavy SmartDrawer — Progression & Micro-étapes */}
          <SmartDrawer
            id={`drilldown-steps-${obj.id}`}
            title="Progression & Micro-étapes"
            icon={<ListChecks className="h-3.5 w-3.5" />}
            heavy
            defaultOpen
            hasChange
            hasAlert={slaDisplay.tone === 'red'}
            alertLabel={slaDisplay.tone === 'red' ? 'SLA dépassé' : undefined}
            lastStep={getActiveStepSummary(obj).label}
            totalItems={allSteps.length}
            bodyClassName="space-y-3 p-4"
          >
            {selectedBlocks.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune étape détaillée configurée sur ce dossier.</p>
            ) : (
              selectedBlocks.map((block) => (
                <div
                  key={block.id}
                  className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--surface-hairline)] pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[var(--foreground)]">
                      {block.title}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {(block.tasks || []).filter((t) => t.status === 'Validé').length}/{(block.tasks || []).length}{' '}
                      validées
                    </span>
                  </div>

                  <div className="space-y-2">
                    {(block.tasks || []).map((step) => {
                      const stepEval = evaluateStepSla(step, nowMs);
                      const isHighlighted =
                        Boolean(highlightLower) && step.title.toLowerCase().includes(highlightLower);
                      const isStepValidated = step.status === 'Validé';
                      const stepPausedMs =
                        (step.slaPausedTotalMs || 0) +
                        (step.status === 'En attente tiers' && step.slaPausedAt
                          ? Math.max(0, nowMs - new Date(step.slaPausedAt).getTime())
                          : 0);

                      return (
                        <div
                          key={step.id}
                          className={`rounded-xl border p-3 transition-colors ${
                            isHighlighted
                              ? 'border-amber-500/45 bg-amber-500/[0.06] ring-1 ring-amber-500/20'
                              : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/60'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              {isStepValidated ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                              ) : step.status === 'En attente tiers' ? (
                                <PauseCircle className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                              ) : step.status === 'Bloqué' || stepEval.level === 'red' ? (
                                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                              ) : (
                                <Clock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                              )}
                              <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                                {step.title}
                              </span>
                              {step.category && (
                                <span className="rounded-md bg-[var(--surface-glass-strong)] px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                                  {step.category}
                                </span>
                              )}
                              {isStepValidated && (
                                <span title="Étape validée et verrouillée" className="text-slate-400">
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {stepPausedMs > 0 && (
                                <span className="rounded-full border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-700 tabular-nums">
                                  {step.waitingThirdParty || 'Tiers'} · {formatDurationCompact(stepPausedMs)}
                                </span>
                              )}
                              <Badge
                                variant={
                                  stepEval.level === 'red' || step.status === 'Bloqué'
                                    ? 'destructive'
                                    : stepEval.level === 'paused'
                                      ? 'default'
                                      : stepEval.level === 'orange'
                                        ? 'warning'
                                        : stepEval.level === 'completed'
                                          ? 'success'
                                          : 'secondary'
                                }
                                className="px-2 py-0.5 text-[10px] tabular-nums"
                              >
                                {step.status === 'Bloqué'
                                  ? step.blockingReason || 'Bloqué'
                                  : stepEval.label}
                              </Badge>
                            </div>
                          </div>

                          {/* Micro-steps list */}
                          {step.microSteps && step.microSteps.length > 0 && (
                            <ul className="mt-2.5 grid grid-cols-1 gap-1 border-t border-[var(--surface-hairline)] pt-2 sm:grid-cols-2">
                              {step.microSteps.map((ms) => (
                                <li
                                  key={ms.id}
                                  className={`flex items-center gap-1.5 text-[11px] ${
                                    ms.isCompleted || isStepValidated
                                      ? 'text-slate-400 line-through'
                                      : 'text-[var(--foreground)]'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                      ms.isCompleted || isStepValidated ? 'bg-emerald-500' : 'bg-amber-500'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{ms.title}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </SmartDrawer>

          {/* 2. Third-party waits & SLA blocks SmartDrawer */}
          <SmartDrawer
            id={`drilldown-blocks-${obj.id}`}
            title="Attentes tiers & Blocages SLA"
            icon={<ShieldAlert className="h-3.5 w-3.5" />}
            hasAlert={pausedOrBlockedSteps.some((s) => s.status === 'Bloqué' || s.status === 'En attente tiers')}
            alertLabel="Impact SLA"
            hasChange={pausedOrBlockedSteps.length > 0}
            lastStep={
              pausedOrBlockedSteps.length > 0
                ? `${pausedOrBlockedSteps.length} étape(s) · ${getObjectivePauseSummaryLabel(obj, nowMs)}`
                : 'Aucune pause tiers ni blocage enregistré'
            }
            totalItems={pausedOrBlockedSteps.length}
            bodyClassName="space-y-2 p-4"
          >
            {pausedOrBlockedSteps.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune interruption SLA enregistrée sur ce dossier.</p>
            ) : (
              pausedOrBlockedSteps.map((s) => (
                <div
                  key={s.id}
                  className="liquid-surface flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--foreground)]">{s.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {s.status === 'En attente tiers'
                        ? `Attente externe : ${s.waitingThirdParty || 'Fournisseur'}`
                        : s.blockingReason || 'Pause historique'}
                      {s.blockingComment ? ` — ${s.blockingComment}` : ''}
                    </p>
                  </div>
                  <Badge variant={s.status === 'Bloqué' ? 'destructive' : 'default'} className="tabular-nums">
                    {(s.slaPausedTotalMs || 0) > 0
                      ? formatDurationCompact(s.slaPausedTotalMs || 0)
                      : s.status}
                  </Badge>
                </div>
              ))
            )}
          </SmartDrawer>

          {/* 3. Dossier metadata SmartDrawer */}
          <SmartDrawer
            id={`drilldown-meta-${obj.id}`}
            title="Métadonnées du dossier"
            icon={<FileText className="h-3.5 w-3.5" />}
            hasChange
            lastStep={[site?.name, assignee?.name, obj.department].filter(Boolean).join(' · ')}
            updatedAt={obj.dueDate}
            bodyClassName="p-4"
          >
            <dl className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Site</dt>
                <dd className="mt-0.5 truncate font-semibold text-[var(--foreground)]">{site?.name || '—'}</dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Domaine / Type</dt>
                <dd className="mt-0.5 truncate font-semibold text-[var(--foreground)]">
                  {obj.department} · {obj.customType || obj.type}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Porteur / Resp.</dt>
                <dd className="mt-0.5 truncate font-semibold text-[var(--foreground)]">
                  {assignee?.name || 'Non assigné'}
                  {manager ? ` (${manager.name})` : ''}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Création / Échéance</dt>
                <dd className="mt-0.5 font-semibold text-[var(--foreground)] tabular-nums">
                  {obj.createdAt ? format(new Date(obj.createdAt), 'dd/MM/yy') : '—'} →{' '}
                  {obj.dueDate ? format(new Date(obj.dueDate), 'dd/MM/yy') : '—'}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Fournisseur</dt>
                <dd className="mt-0.5 truncate font-semibold text-[var(--foreground)]">{obj.supplierName || '—'}</dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Montant engagé</dt>
                <dd className={`mt-0.5 truncate font-semibold text-[var(--foreground)] tabular-nums ${maskClass}`}>
                  {typeof obj.quoteAmount === 'number' && obj.quoteAmount > 0
                    ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(obj.quoteAmount)} ${obj.currency || 'DZD'}`
                    : '—'}
                </dd>
              </div>
            </dl>
          </SmartDrawer>

          {/* 4. Audit trail SmartDrawer */}
          <SmartDrawer
            id={`drilldown-journal-${obj.id}`}
            title="Journal d’audit & Traçabilité"
            icon={<History className="h-3.5 w-3.5" />}
            hasChange={selectedTimeline.length > 0}
            lastStep={
              selectedTimeline[0]
                ? `${selectedTimeline[0].badge} — ${selectedTimeline[0].detail}`
                : 'Aucune trace récente'
            }
            updatedAt={selectedTimeline[0]?.timestamp}
            totalItems={selectedTimeline.length}
            bodyClassName="space-y-2 p-4"
          >
            {selectedTimeline.length === 0 ? (
              <p className="text-xs text-slate-400">Aucun événement enregistré.</p>
            ) : (
              selectedTimeline.slice(0, 15).map((entry) => (
                <div
                  key={entry.id}
                  className="liquid-surface flex items-start justify-between gap-3 rounded-xl px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-[var(--foreground)]">{entry.badge}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="text-slate-300">{entry.detail}</span>
                    <p className="mt-0.5 text-[10px] text-slate-400">{entry.actorName}</p>
                  </div>
                  <time className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                    {format(new Date(entry.timestamp), 'dd/MM HH:mm', { locale: fr })}
                  </time>
                </div>
              ))
            )}
          </SmartDrawer>
        </div>
      </SmartDrawerGroup>
    );
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="full"
      testId="analysis-drilldown-xl-modal"
      headerLeft={
        selectedObjective ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedObjectiveId(null)}
            className="h-9 min-h-[36px] shrink-0 gap-1.5 px-3 text-xs font-semibold"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Retour à la liste d’analyse
          </Button>
        ) : (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${toneClass}`}>
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
        )
      }
      title={
        selectedObjective ? (
          <span className="inline-flex min-w-0 items-center gap-2">
            <span className="truncate">{selectedObjective.title}</span>
          </span>
        ) : (
          <span className="inline-flex min-w-0 items-center gap-2">
            <span className="truncate">{context.title}</span>
            <Badge variant="secondary" className="shrink-0 px-2 py-0.5 text-xs tabular-nums">
              {filteredObjectives.length} dossier{filteredObjectives.length > 1 ? 's' : ''}
            </Badge>
          </span>
        )
      }
      subtitle={
        selectedObjective
          ? `${context.title} · ${periodLabel}`
          : `${periodLabel}${context.subtitle ? ` · ${context.subtitle}` : ''}`
      }
      headerRight={
        selectedObjective ? (
          onOpenFullOperation ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 min-h-[36px] text-xs"
              onClick={() => {
                const targetId = selectedObjective.id;
                onClose();
                onOpenFullOperation(targetId);
              }}
            >
              Ouvrir fiche complète
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : undefined
        ) : (
          <div className="hidden items-center gap-2 xl:flex">
            <div className="relative w-52">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Filtrer cette sélection…"
                aria-label="Filtrer les dossiers de l'analyse"
                className="liquid-input h-8.5 w-full rounded-xl pl-8 pr-7 text-xs placeholder:text-slate-400"
              />
              {quickSearch && (
                <button
                  type="button"
                  onClick={() => setQuickSearch('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-[var(--foreground)]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Filtre rapide SLA dans la sélection"
              className="liquid-pill inline-flex items-center rounded-xl p-0.5"
            >
              {(
                [
                  { id: 'all', label: 'Tous' },
                  { id: 'overdue', label: 'En retard' },
                  { id: 'at_risk', label: 'À risque' },
                  { id: 'paused', label: 'Pause tiers' },
                  { id: 'on_time', label: 'SLA OK' }
                ] as const
              ).map((opt) => {
                const active = quickFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setQuickFilter(opt.id)}
                    className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-2 text-[11px] font-medium transition-colors ${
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
          </div>
        )
      }
      bodyClassName="flex flex-col p-0 overflow-hidden"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {selectedObjective
              ? `Fiche en inspection · ${
                  isObjectiveLockedTerminal(selectedObjective.status)
                    ? 'Dossier verrouillé définitivement'
                    : isObjectiveLaunched(selectedObjective.status)
                      ? 'Flux engagé : aucun retour en arrière autorisé'
                      : 'Dossier non lancé'
                }`
              : `${filteredObjectives.length} / ${baseObjectives.length} dossier${
                  baseObjectives.length > 1 ? 's' : ''
                } · Intégrité sens unique préservée sur les dossiers lancés`}
          </span>

          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Fermer
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={(selectedObjective ? 1 : filteredObjectives.length) === 0}
              onClick={handleExportSelection}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exporter cette sélection
            </Button>
          </div>
        </div>
      }
    >
      {selectedObjective ? (
        renderDetailView(selectedObjective)
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Secondary responsive quick filter strip for viewports < xl */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/70 px-5 py-2 xl:hidden">
            <div className="relative min-w-[180px] flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Filtrer cette sélection…"
                aria-label="Filtrer les dossiers de l'analyse (compact)"
                className="liquid-input h-8 w-full rounded-xl pl-8 pr-7 text-xs placeholder:text-slate-400"
              />
            </div>
            <div className="liquid-pill inline-flex items-center rounded-xl p-0.5">
              {(
                [
                  { id: 'all', label: 'Tous' },
                  { id: 'overdue', label: 'En retard' },
                  { id: 'at_risk', label: 'À risque' },
                  { id: 'paused', label: 'Pause tiers' },
                  { id: 'on_time', label: 'SLA OK' }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={quickFilter === opt.id}
                  onClick={() => setQuickFilter(opt.id)}
                  className={`h-7 cursor-pointer whitespace-nowrap rounded-lg px-2 text-[11px] font-medium transition-colors ${
                    quickFilter === opt.id
                      ? 'bg-[var(--surface-glass-strong)] font-semibold text-emerald-700 shadow-xs'
                      : 'text-slate-400 hover:text-[var(--foreground)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Independently Scrollable Dossier Table */}
          <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
            {filteredObjectives.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-14 text-center">
                <CheckCircle2 className="mb-3 h-8 w-8 text-emerald-600/65" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--foreground)]">
                  Aucun dossier ne correspond à cette sélection
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-400">
                  Ajustez les filtres rapides ci-dessus ou élargissez la période analysée.
                </p>
                {(quickFilter !== 'all' || quickSearch) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      setQuickFilter('all');
                      setQuickSearch('');
                    }}
                  >
                    Réinitialiser les filtres rapides
                  </Button>
                )}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-[var(--surface-hairline)] bg-[var(--card)]/95 text-[11px] uppercase tracking-wider text-slate-400 backdrop-blur-md">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Réf.</th>
                    <th className="px-4 py-3 font-semibold">Titre</th>
                    <th className="px-4 py-3 font-semibold">Flux</th>
                    <th className="px-4 py-3 font-semibold">Étape actuelle</th>
                    <th className="px-4 py-3 font-semibold">SLA restant / dépassement</th>
                    <th className="px-4 py-3 font-semibold">Motif de pause tiers</th>
                    <th className="w-10 px-3 py-3 text-right font-semibold">
                      <span className="sr-only">Inspecter</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--surface-hairline)]">
                  {filteredObjectives.map((obj) => {
                    const flowMeta = getFlowBadgeMeta(obj, workflowTemplates);
                    const stepSummary = getActiveStepSummary(obj);
                    const progress = computeOperationProgress(obj);
                    const slaDisplay = formatOperationSlaDisplay(obj, nowMs);
                    const pauseSummary = getObjectivePauseSummaryLabel(obj, nowMs);
                    const site = siteMap.get(obj.siteId);
                    const assignee = userMap.get(obj.assigneeId);
                    const launched = isObjectiveLaunched(obj.status);

                    return (
                      <tr
                        key={obj.id}
                        tabIndex={0}
                        role="button"
                        onClick={() => setSelectedObjectiveId(obj.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedObjectiveId(obj.id);
                          }
                        }}
                        className="group cursor-pointer transition-colors hover:bg-[var(--surface-subtle)] focus-visible:bg-[var(--surface-subtle)]"
                      >
                        <td className="whitespace-nowrap px-4 py-3 align-middle">
                          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-300 tabular-nums">
                            <span>{obj.internalReference || `#${obj.id.slice(-6).toUpperCase()}`}</span>
                            {launched && (
                              <span
                                title="Dossier engagé — flux sens unique verrouillé"
                                className="text-slate-400"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="max-w-[260px] px-4 py-3 align-middle">
                          <p className="truncate font-semibold text-[var(--foreground)] group-hover:text-emerald-700">
                            {obj.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 truncate text-[10px] text-slate-400">
                            {site && (
                              <span className="inline-flex items-center gap-1 truncate">
                                <Building2 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                {site.name}
                              </span>
                            )}
                            {assignee && (
                              <span className="inline-flex items-center gap-1 truncate">
                                <UserIcon className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                {assignee.name}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 align-middle">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${flowMeta.className}`}
                          >
                            {flowMeta.label}
                          </span>
                        </td>

                        <td className="max-w-[230px] px-4 py-3 align-middle">
                          <p className="truncate font-medium text-slate-200">{stepSummary.label}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <svg
                              viewBox="0 0 100 5"
                              preserveAspectRatio="none"
                              aria-hidden="true"
                              className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full"
                            >
                              <rect x="0" y="0" width="100" height="5" rx="2.5" className="fill-slate-800" />
                              <rect
                                x="0"
                                y="0"
                                width={progress.pct}
                                height="5"
                                rx="2.5"
                                className={
                                  slaDisplay.tone === 'red'
                                    ? 'fill-red-500'
                                    : slaDisplay.tone === 'blue'
                                      ? 'fill-blue-500'
                                      : slaDisplay.tone === 'amber'
                                        ? 'fill-amber-500'
                                        : 'fill-emerald-500'
                                }
                              />
                            </svg>
                            <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                              {progress.pct}%
                            </span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 align-middle">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${slaDisplay.badgeClass}`}
                          >
                            {slaDisplay.label}
                          </span>
                        </td>

                        <td className="max-w-[180px] px-4 py-3 align-middle">
                          <span
                            className={`block truncate tabular-nums ${
                              pauseSummary === '—' ? 'text-slate-400' : 'font-medium text-blue-700'
                            }`}
                          >
                            {pauseSummary}
                          </span>
                        </td>

                        <td className="px-3 py-3 text-right align-middle">
                          <ChevronRight
                            className="ml-auto h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-600"
                            aria-hidden="true"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
