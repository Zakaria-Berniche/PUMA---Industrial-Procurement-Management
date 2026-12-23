import { differenceInCalendarDays, endOfDay, format, parseISO, startOfDay, subDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import type jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  computeCycleMetrics,
  DOSSIER_FLOW_LABELS,
  getActiveStepSummary,
  getObjectiveSteps,
  HOUR_MS,
  isActiveObjective,
  isBlockedObjective,
  isCritical48hObjective,
  isOverdueObjective,
  resolveDossierCategory,
  type DossierFlowCategory
} from '../dashboard/dashboardHelpers';
import { formatOperationSlaDisplay } from '../operations/operationsHelpers';
import { evaluateObjectiveSla, evaluateStepSla, formatDurationCompact } from '../../lib/slaUtils';
import { presentPdf } from '../../lib/pdfUtils';
import {
  PdfLayoutContext,
  TONE_PALETTES,
  buildPillTableHooks,
  formatPdfDate,
  formatPdfNumber,
  sanitizePdfText,
  type SemanticTone
} from '../../lib/pdfTheme';
import type { CompanyInfo } from '../../store/slices/createDataSlice';
import type { Objective, ReportConfig, Site, User, WorkflowTemplate } from '../../types';

export type AnalysisPeriod = '7d' | '30d' | '90d' | '365d' | 'custom';

export interface AnalysisPeriodOption {
  id: AnalysisPeriod;
  label: string;
  fullLabel: string;
  days: number;
}

export const ANALYSIS_PERIOD_OPTIONS: AnalysisPeriodOption[] = [
  { id: '7d', label: '7j', fullLabel: '7 derniers jours', days: 7 },
  { id: '30d', label: '30j', fullLabel: '30 derniers jours', days: 30 },
  { id: '90d', label: 'Trim.', fullLabel: 'Trimestre (90j)', days: 90 },
  { id: '365d', label: 'Année', fullLabel: 'Année (365j)', days: 365 },
  { id: 'custom', label: 'Perso.', fullLabel: 'Période personnalisée', days: 30 }
];

export const FLOW_DISPLAY_ORDER: Array<{
  key: DossierFlowCategory;
  label: string;
  barClass: string;
  dotClass: string;
  badgeClass: string;
}> = [
  {
    key: 'local_biens',
    label: DOSSIER_FLOW_LABELS.local_biens,
    barClass: 'fill-emerald-500',
    dotClass: 'bg-emerald-500',
    badgeClass: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700'
  },
  {
    key: 'local_services',
    label: DOSSIER_FLOW_LABELS.local_services,
    barClass: 'fill-blue-500',
    dotClass: 'bg-blue-500',
    badgeClass: 'border-blue-500/25 bg-blue-500/10 text-blue-700'
  },
  {
    key: 'comex_import',
    label: DOSSIER_FLOW_LABELS.comex_import,
    barClass: 'fill-violet-500',
    dotClass: 'bg-violet-500',
    badgeClass: 'border-violet-500/25 bg-violet-500/10 text-violet-700'
  },
  {
    key: 'fast_track',
    label: DOSSIER_FLOW_LABELS.fast_track,
    barClass: 'fill-amber-500',
    dotClass: 'bg-amber-500',
    badgeClass: 'border-amber-500/30 bg-amber-500/12 text-amber-800'
  }
];

export interface AnalysisDateWindow {
  startMs: number;
  endMs: number;
  prevStartMs: number;
  prevEndMs: number;
  spanDays: number;
  label: string;
}

export function resolveAnalysisWindow(
  period: AnalysisPeriod,
  customStart: string,
  customEnd: string,
  nowMs: number
): AnalysisDateWindow {
  const nowDate = new Date(nowMs);
  if (period === 'custom') {
    const parsedStart = customStart ? parseISO(customStart) : subDays(nowDate, 30);
    const parsedEnd = customEnd ? parseISO(customEnd) : nowDate;
    const validStart = Number.isNaN(parsedStart.getTime()) ? subDays(nowDate, 30) : parsedStart;
    const validEnd = Number.isNaN(parsedEnd.getTime()) ? nowDate : parsedEnd;
    const startDate = validStart <= validEnd ? startOfDay(validStart) : startOfDay(validEnd);
    const endDate = validStart <= validEnd ? endOfDay(validEnd) : endOfDay(validStart);
    const spanDays = Math.max(1, differenceInCalendarDays(endDate, startDate) + 1);
    const prevEndMs = startDate.getTime() - 1;
    const prevStartMs = startOfDay(subDays(startDate, spanDays)).getTime();

    return {
      startMs: startDate.getTime(),
      endMs: endDate.getTime(),
      prevStartMs,
      prevEndMs,
      spanDays,
      label: `${format(startDate, 'dd MMM yyyy', { locale: fr })} – ${format(endDate, 'dd MMM yyyy', { locale: fr })}`
    };
  }

  const opt = ANALYSIS_PERIOD_OPTIONS.find((p) => p.id === period) || ANALYSIS_PERIOD_OPTIONS[1];
  const endDate = endOfDay(nowDate);
  const startDate = startOfDay(subDays(nowDate, opt.days - 1));
  const prevEndMs = startDate.getTime() - 1;
  const prevStartMs = startOfDay(subDays(startDate, opt.days)).getTime();

  return {
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
    prevStartMs,
    prevEndMs,
    spanDays: opt.days,
    label: opt.fullLabel
  };
}

function getObjectiveRefMs(objective: Objective): number {
  const raw = objective.createdAt || objective.startDate;
  const ms = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(ms) ? ms : NaN;
}

function getObjectiveCompletedMs(objective: Objective): number {
  const ms = objective.completedAt ? new Date(objective.completedAt).getTime() : NaN;
  return Number.isFinite(ms) ? ms : NaN;
}

export function splitObjectivesByWindow(
  objectives: Objective[],
  windowRange: AnalysisDateWindow
): { periodN: Objective[]; periodPrev: Objective[] } {
  const inRange = (o: Objective, startMs: number, endMs: number): boolean => {
    const refMs = getObjectiveRefMs(o);
    const doneMs = getObjectiveCompletedMs(o);
    const refMatch = Number.isFinite(refMs) && refMs >= startMs && refMs <= endMs;
    const doneMatch = Number.isFinite(doneMs) && doneMs >= startMs && doneMs <= endMs;
    return refMatch || doneMatch;
  };

  const periodN = objectives.filter((o) => inRange(o, windowRange.startMs, windowRange.endMs));
  const periodPrev = objectives.filter((o) => inRange(o, windowRange.prevStartMs, windowRange.prevEndMs));

  return { periodN, periodPrev };
}

export function isObjectiveSlaOverdue(objective: Objective, nowMs: number): boolean {
  if (objective.status === 'Annulé') return false;
  if (objective.status === 'Terminé') {
    const doneMs = getObjectiveCompletedMs(objective);
    const dueMs = objective.dueDate ? new Date(objective.dueDate).getTime() : NaN;
    return Number.isFinite(doneMs) && Number.isFinite(dueMs) && doneMs > dueMs;
  }
  return isOverdueObjective(objective, nowMs) || isBlockedObjective(objective);
}

export function isObjectiveSlaAtRisk(objective: Objective, nowMs: number): boolean {
  if (!isActiveObjective(objective)) return false;
  if (isObjectiveSlaOverdue(objective, nowMs)) return false;
  const sla = evaluateObjectiveSla(objective, nowMs);
  return (
    isCritical48hObjective(objective, nowMs) ||
    sla.level === 'orange' ||
    sla.level === 'paused' ||
    objective.healthStatus === 'Attention'
  );
}

export type SlaBucketState = 'on_time' | 'at_risk' | 'overdue';

export function classifyObjectiveSlaBucket(objective: Objective, nowMs: number): SlaBucketState {
  if (isObjectiveSlaOverdue(objective, nowMs)) return 'overdue';
  if (isObjectiveSlaAtRisk(objective, nowMs)) return 'at_risk';
  return 'on_time';
}

export function computeObjectiveThirdPartyWaitMs(objective: Objective, nowMs: number): number {
  const steps = getObjectiveSteps(objective);
  return steps.reduce((acc, step) => {
    let paused = step.slaPausedTotalMs || 0;
    if (step.status === 'En attente tiers' && step.slaPausedAt) {
      const started = new Date(step.slaPausedAt).getTime();
      if (Number.isFinite(started)) paused += Math.max(0, nowMs - started);
    }
    return acc + paused;
  }, 0);
}

export function getObjectivePauseSummaryLabel(objective: Objective, nowMs: number): string {
  const steps = getObjectiveSteps(objective);
  const pausedMs = computeObjectiveThirdPartyWaitMs(objective, nowMs);

  const activePaused = steps.find((s) => s.status === 'En attente tiers');
  if (activePaused) {
    const party = activePaused.waitingThirdParty || 'Fournisseur';
    return pausedMs > 0 ? `${party} (${formatDurationCompact(pausedMs)})` : `Attente ${party}`;
  }

  const activeBlocked = steps.find((s) => s.status === 'Bloqué' && s.blockingReason);
  if (activeBlocked?.blockingReason) {
    return activeBlocked.blockingReason;
  }

  if (pausedMs > 0) {
    const partyStep = steps.find((s) => (s.slaPausedTotalMs || 0) > 0 && s.waitingThirdParty);
    const party = partyStep?.waitingThirdParty || 'Tiers';
    return `${party} (${formatDurationCompact(pausedMs)})`;
  }

  if (objective.status === 'En validation' || steps.some((s) => s.status === 'Fait')) {
    return 'Validation interne';
  }

  return '—';
}

export interface KpiDelta {
  label: string;
  direction: 'up' | 'down' | 'flat';
  isPositive: boolean;
}

function buildDelta(curr: number, prev: number, unit: 'pct' | 'pts', invertGood = false): KpiDelta {
  if (prev === 0 && curr === 0) {
    return { label: 'Stable', direction: 'flat', isPositive: true };
  }
  const diff = curr - prev;
  if (Math.abs(diff) < 0.05) {
    return { label: 'Stable', direction: 'flat', isPositive: true };
  }
  const direction = diff > 0 ? 'up' : 'down';
  const isPositive = invertGood ? diff < 0 : diff > 0;

  if (unit === 'pts') {
    const pts = Math.round(diff);
    return {
      label: `${pts > 0 ? '+' : ''}${pts} pts`,
      direction,
      isPositive
    };
  }

  const pct = prev > 0 ? Math.round((diff / prev) * 100) : 100;
  return {
    label: `${pct > 0 ? '+' : ''}${pct}%`,
    direction,
    isPositive
  };
}

export interface AnalysisKpiSummary {
  totalCount: number;
  closedCount: number;
  activeCount: number;
  volumeDelta: KpiDelta;
  slaCompliancePct: number | null;
  slaCompliantCount: number;
  slaDelta: KpiDelta;
  avgCycleLabel: string;
  avgCycleHours: number;
  targetSlaLabel: string;
  targetSlaHours: number;
  isWithinCycleTarget: boolean;
  cycleBasisLabel: string;
  cycleDelta: KpiDelta;
  totalThirdPartyWaitMs: number;
  thirdPartyWaitLabel: string;
  thirdPartyObjectiveIds: string[];
  thirdPartyStepsCount: number;
  thirdPartyDelta: KpiDelta;
  delayedCount: number;
  delayedPct: number;
  delayedObjectiveIds: string[];
  delayedDelta: KpiDelta;
  compliantObjectiveIds: string[];
  allObjectiveIds: string[];
}

export function computeAnalysisKpis(
  periodN: Objective[],
  periodPrev: Objective[],
  nowMs: number
): AnalysisKpiSummary {
  const validN = periodN.filter((o) => o.status !== 'Annulé');
  const validPrev = periodPrev.filter((o) => o.status !== 'Annulé');

  const totalCount = validN.length;
  const closedCount = validN.filter((o) => o.status === 'Terminé').length;
  const activeCount = totalCount - closedCount;

  const delayedObjsN = validN.filter((o) => isObjectiveSlaOverdue(o, nowMs));
  const delayedObjsPrev = validPrev.filter((o) => isObjectiveSlaOverdue(o, nowMs));
  const delayedCount = delayedObjsN.length;
  const delayedPct = totalCount > 0 ? Math.round((delayedCount / totalCount) * 100) : 0;
  const delayedPctPrev = validPrev.length > 0 ? Math.round((delayedObjsPrev.length / validPrev.length) * 100) : 0;

  const compliantObjsN = validN.filter((o) => !isObjectiveSlaOverdue(o, nowMs) && o.healthStatus !== 'Critique');
  const compliantObjsPrev = validPrev.filter((o) => !isObjectiveSlaOverdue(o, nowMs) && o.healthStatus !== 'Critique');
  const slaCompliancePct = totalCount > 0 ? Math.round((compliantObjsN.length / totalCount) * 100) : null;
  const slaCompliancePrev =
    validPrev.length > 0 ? Math.round((compliantObjsPrev.length / validPrev.length) * 100) : null;

  const cycleN = computeCycleMetrics(validN, nowMs);
  const cyclePrev = computeCycleMetrics(validPrev, nowMs);

  let totalThirdPartyWaitMs = 0;
  let thirdPartyStepsCount = 0;
  const thirdPartyObjectiveIds: string[] = [];

  for (const op of validN) {
    const ms = computeObjectiveThirdPartyWaitMs(op, nowMs);
    const steps = getObjectiveSteps(op);
    const pausedSteps = steps.filter((s) => s.status === 'En attente tiers' || (s.slaPausedTotalMs || 0) > 0).length;
    if (ms > 0 || pausedSteps > 0) {
      totalThirdPartyWaitMs += ms;
      thirdPartyStepsCount += Math.max(1, pausedSteps);
      thirdPartyObjectiveIds.push(op.id);
    }
  }

  let prevThirdPartyWaitMs = 0;
  for (const op of validPrev) {
    prevThirdPartyWaitMs += computeObjectiveThirdPartyWaitMs(op, nowMs);
  }

  return {
    totalCount,
    closedCount,
    activeCount,
    volumeDelta: buildDelta(totalCount, validPrev.length, 'pct', false),
    slaCompliancePct,
    slaCompliantCount: compliantObjsN.length,
    slaDelta:
      slaCompliancePct !== null && slaCompliancePrev !== null
        ? buildDelta(slaCompliancePct, slaCompliancePrev, 'pts', false)
        : { label: 'N-1 n/d', direction: 'flat', isPositive: true },
    avgCycleLabel: cycleN.avgCycleLabel,
    avgCycleHours: cycleN.avgCycleHours,
    targetSlaLabel: cycleN.targetLabel,
    targetSlaHours: cycleN.targetHours,
    isWithinCycleTarget: cycleN.isWithinTarget,
    cycleBasisLabel: cycleN.basisLabel,
    cycleDelta:
      cycleN.avgCycleHours > 0 && cyclePrev.avgCycleHours > 0
        ? buildDelta(cycleN.avgCycleHours, cyclePrev.avgCycleHours, 'pct', true)
        : { label: 'Stable', direction: 'flat', isPositive: true },
    totalThirdPartyWaitMs,
    thirdPartyWaitLabel: totalThirdPartyWaitMs > 0 ? formatDurationCompact(totalThirdPartyWaitMs) : '0h',
    thirdPartyObjectiveIds,
    thirdPartyStepsCount,
    thirdPartyDelta: buildDelta(
      Math.round(totalThirdPartyWaitMs / HOUR_MS),
      Math.round(prevThirdPartyWaitMs / HOUR_MS),
      'pct',
      true
    ),
    delayedCount,
    delayedPct,
    delayedObjectiveIds: delayedObjsN.map((o) => o.id),
    delayedDelta:
      validPrev.length > 0
        ? buildDelta(delayedPct, delayedPctPrev, 'pts', true)
        : { label: 'Stable', direction: 'flat', isPositive: delayedCount === 0 },
    compliantObjectiveIds: compliantObjsN.map((o) => o.id),
    allObjectiveIds: validN.map((o) => o.id)
  };
}

export interface TimeSeriesBucket {
  key: string;
  label: string;
  rangeLabel: string;
  onTime: number;
  atRisk: number;
  overdue: number;
  total: number;
  slaRate: number;
  objectiveIds: string[];
}

export function buildSlaTimeSeries(
  periodN: Objective[],
  period: AnalysisPeriod,
  windowRange: AnalysisDateWindow,
  nowMs: number
): TimeSeriesBucket[] {
  const valid = periodN.filter((o) => o.status !== 'Annulé');
  const bucketCount =
    period === '7d' ? 7 : period === '365d' ? 12 : period === '90d' ? 6 : 6;

  const totalSpanMs = Math.max(1, windowRange.endMs - windowRange.startMs + 1);
  const stepMs = totalSpanMs / bucketCount;

  const buckets: TimeSeriesBucket[] = Array.from({ length: bucketCount }, (_, i) => {
    const bStartMs = windowRange.startMs + Math.floor(i * stepMs);
    const bEndMs = i === bucketCount - 1 ? windowRange.endMs : windowRange.startMs + Math.floor((i + 1) * stepMs) - 1;
    const bStartDate = new Date(bStartMs);
    const bEndDate = new Date(bEndMs);

    let label: string;
    let rangeLabel: string;
    if (period === '7d') {
      label = format(bStartDate, 'EEE d', { locale: fr });
      rangeLabel = format(bStartDate, 'EEEE d MMM yyyy', { locale: fr });
    } else if (period === '365d') {
      label = format(bStartDate, 'MMM', { locale: fr });
      rangeLabel = `${format(bStartDate, 'dd MMM', { locale: fr })} – ${format(bEndDate, 'dd MMM yyyy', { locale: fr })}`;
    } else {
      label = format(bStartDate, 'dd/MM');
      rangeLabel = `${format(bStartDate, 'dd MMM', { locale: fr })} – ${format(bEndDate, 'dd MMM', { locale: fr })}`;
    }

    return {
      key: `bucket_${i}`,
      label,
      rangeLabel,
      onTime: 0,
      atRisk: 0,
      overdue: 0,
      total: 0,
      slaRate: 100,
      objectiveIds: []
    };
  });

  for (const op of valid) {
    const refMs = getObjectiveRefMs(op);
    const doneMs = getObjectiveCompletedMs(op);
    const anchorMs =
      Number.isFinite(refMs) && refMs >= windowRange.startMs && refMs <= windowRange.endMs
        ? refMs
        : Number.isFinite(doneMs) && doneMs >= windowRange.startMs && doneMs <= windowRange.endMs
          ? doneMs
          : windowRange.endMs;

    const rawIdx = Math.floor((anchorMs - windowRange.startMs) / stepMs);
    const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx));
    const bucket = buckets[idx];
    const cls = classifyObjectiveSlaBucket(op, nowMs);

    bucket.total += 1;
    bucket.objectiveIds.push(op.id);
    if (cls === 'overdue') bucket.overdue += 1;
    else if (cls === 'at_risk') bucket.atRisk += 1;
    else bucket.onTime += 1;
  }

  for (const b of buckets) {
    b.slaRate = b.total > 0 ? Math.round(((b.total - b.overdue) / b.total) * 100) : 100;
  }

  return buckets;
}

export interface FlowComparisonRow {
  category: DossierFlowCategory;
  label: string;
  barClass: string;
  dotClass: string;
  badgeClass: string;
  count: number;
  sharePct: number;
  avgCycleHours: number;
  avgCycleLabel: string;
  targetSlaHours: number;
  targetSlaLabel: string;
  isWithinTarget: boolean;
  slaRate: number;
  overdueCount: number;
  objectiveIds: string[];
}

export function buildFlowComparison(
  periodN: Objective[],
  templates: WorkflowTemplate[],
  nowMs: number
): FlowComparisonRow[] {
  const valid = periodN.filter((o) => o.status !== 'Annulé');
  const total = valid.length;

  return FLOW_DISPLAY_ORDER.map((meta) => {
    const subset = valid.filter((o) => resolveDossierCategory(o, templates) === meta.key);
    const cycle = computeCycleMetrics(subset, nowMs);
    const overdueCount = subset.filter((o) => isObjectiveSlaOverdue(o, nowMs)).length;
    const slaRate = subset.length > 0 ? Math.round(((subset.length - overdueCount) / subset.length) * 100) : 100;

    return {
      category: meta.key,
      label: meta.label,
      barClass: meta.barClass,
      dotClass: meta.dotClass,
      badgeClass: meta.badgeClass,
      count: subset.length,
      sharePct: total > 0 ? Math.round((subset.length / total) * 100) : 0,
      avgCycleHours: cycle.avgCycleHours,
      avgCycleLabel: cycle.avgCycleLabel,
      targetSlaHours: cycle.targetHours,
      targetSlaLabel: cycle.targetLabel,
      isWithinTarget: cycle.isWithinTarget,
      slaRate,
      overdueCount,
      objectiveIds: subset.map((o) => o.id)
    };
  });
}

export interface BlockingCauseRow {
  key: 'fournisseur' | 'banque' | 'douane' | 'validation' | 'technique';
  label: string;
  subtitle: string;
  pausedMs: number;
  durationLabel: string;
  stepCount: number;
  objectiveCount: number;
  objectiveIds: string[];
  sharePct: number;
  barClass: string;
  dotClass: string;
}

export function buildBlockingBreakdown(periodN: Objective[], nowMs: number): BlockingCauseRow[] {
  const valid = periodN.filter((o) => o.status !== 'Annulé');

  const buckets: Record<
    BlockingCauseRow['key'],
    {
      label: string;
      subtitle: string;
      pausedMs: number;
      stepCount: number;
      objSet: Set<string>;
      barClass: string;
      dotClass: string;
    }
  > = {
    fournisseur: {
      label: 'Fournisseur',
      subtitle: 'Attente devis, relance ou indisponibilité',
      pausedMs: 0,
      stepCount: 0,
      objSet: new Set(),
      barClass: 'fill-blue-500',
      dotClass: 'bg-blue-500'
    },
    banque: {
      label: 'Banque & Finance',
      subtitle: 'Domiciliation, LC, SWIFT ou budget',
      pausedMs: 0,
      stepCount: 0,
      objSet: new Set(),
      barClass: 'fill-violet-500',
      dotClass: 'bg-violet-500'
    },
    douane: {
      label: 'Douane & Transit',
      subtitle: 'Dédouanement, conformité import / port',
      pausedMs: 0,
      stepCount: 0,
      objSet: new Set(),
      barClass: 'fill-cyan-500',
      dotClass: 'bg-cyan-500'
    },
    validation: {
      label: 'Validation interne',
      subtitle: 'Approbation direction, étape soumise ou bloquée',
      pausedMs: 0,
      stepCount: 0,
      objSet: new Set(),
      barClass: 'fill-amber-500',
      dotClass: 'bg-amber-500'
    },
    technique: {
      label: 'Technique & Stock',
      subtitle: 'Rupture stock, aléa technique ou force majeure',
      pausedMs: 0,
      stepCount: 0,
      objSet: new Set(),
      barClass: 'fill-red-500',
      dotClass: 'bg-red-500'
    }
  };

  for (const op of valid) {
    const steps = getObjectiveSteps(op);
    let opMarkedValidation = false;

    for (const step of steps) {
      let stepPausedMs = step.slaPausedTotalMs || 0;
      if (step.status === 'En attente tiers' && step.slaPausedAt) {
        const started = new Date(step.slaPausedAt).getTime();
        if (Number.isFinite(started)) stepPausedMs += Math.max(0, nowMs - started);
      }

      if (stepPausedMs > 0 || step.status === 'En attente tiers') {
        const party = step.waitingThirdParty || 'Fournisseur';
        const key: BlockingCauseRow['key'] =
          party === 'Banque' ? 'banque' : party === 'Douane' ? 'douane' : 'fournisseur';
        buckets[key].pausedMs += stepPausedMs;
        buckets[key].stepCount += 1;
        buckets[key].objSet.add(op.id);
      }

      if (step.status === 'Bloqué' || step.blockingReason) {
        const r = step.blockingReason;
        if (r === 'Fournisseur Indisponible' || r === 'Devis Manquant') {
          buckets.fournisseur.stepCount += 1;
          buckets.fournisseur.objSet.add(op.id);
        } else if (r === 'Budget Insuffisant') {
          buckets.banque.stepCount += 1;
          buckets.banque.objSet.add(op.id);
        } else if (r === 'Attente Validation') {
          buckets.validation.stepCount += 1;
          buckets.validation.objSet.add(op.id);
          opMarkedValidation = true;
        } else {
          buckets.technique.stepCount += 1;
          buckets.technique.objSet.add(op.id);
        }
      } else if (step.status === 'Fait' && step.isValidationRequired) {
        buckets.validation.stepCount += 1;
        buckets.validation.objSet.add(op.id);
        opMarkedValidation = true;
      }
    }

    if (!opMarkedValidation && op.status === 'En validation') {
      buckets.validation.stepCount += 1;
      buckets.validation.objSet.add(op.id);
    }
  }

  const allEntries = (Object.entries(buckets) as Array<[BlockingCauseRow['key'], (typeof buckets)['fournisseur']]>)
    .filter(([key, b]) => key !== 'technique' || b.stepCount > 0 || b.pausedMs > 0);

  const totalWeight = allEntries.reduce((sum, [, b]) => {
    const score = b.pausedMs > 0 ? b.pausedMs / HOUR_MS : b.stepCount * 4;
    return sum + score;
  }, 0);

  return allEntries
    .map(([key, b]) => {
      const weight = b.pausedMs > 0 ? b.pausedMs / HOUR_MS : b.stepCount * 4;
      const sharePct = totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0;
      return {
        key,
        label: b.label,
        subtitle: b.subtitle,
        pausedMs: b.pausedMs,
        durationLabel: b.pausedMs > 0 ? formatDurationCompact(b.pausedMs) : `${b.stepCount} cas`,
        stepCount: b.stepCount,
        objectiveCount: b.objSet.size,
        objectiveIds: Array.from(b.objSet),
        sharePct,
        barClass: b.barClass,
        dotClass: b.dotClass
      };
    })
    .sort((a, b) => b.pausedMs - a.pausedMs || b.stepCount - a.stepCount || b.objectiveCount - a.objectiveCount);
}

export interface SlowCriticalPointRow {
  key: string;
  title: string;
  category: string;
  sampleMicroStep?: string;
  occurrences: number;
  overdueCount: number;
  pausedCount: number;
  atRiskCount: number;
  avgDurationHours: number;
  avgDurationLabel: string;
  avgSlaHours: number;
  avgSlaLabel: string;
  maxOverrunMs: number;
  severity: 'critical' | 'warning' | 'paused' | 'nominal';
  statusLabel: string;
  objectiveIds: string[];
}

export function buildSlowestCriticalPoints(periodN: Objective[], nowMs: number): SlowCriticalPointRow[] {
  const valid = periodN.filter((o) => o.status !== 'Annulé');

  interface Acc {
    title: string;
    category: string;
    sampleMicroStep?: string;
    occurrences: number;
    overdueCount: number;
    pausedCount: number;
    atRiskCount: number;
    totalDurationHours: number;
    durationSamples: number;
    totalSlaHours: number;
    maxOverrunMs: number;
    objSet: Set<string>;
  }

  const map = new Map<string, Acc>();

  for (const op of valid) {
    const steps = getObjectiveSteps(op);
    for (const step of steps) {
      const title = (step.title || 'Étape sans titre').trim();
      const category = (step.category || step.type || 'Général').trim();
      const key = `${title.toLowerCase()}__${category.toLowerCase()}`;

      const entry = map.get(key) || {
        title,
        category,
        occurrences: 0,
        overdueCount: 0,
        pausedCount: 0,
        atRiskCount: 0,
        totalDurationHours: 0,
        durationSamples: 0,
        totalSlaHours: 0,
        maxOverrunMs: 0,
        objSet: new Set<string>()
      };

      entry.occurrences += 1;
      entry.objSet.add(op.id);

      const slaHours = typeof step.slaHours === 'number' && step.slaHours > 0 ? step.slaHours : 24;
      entry.totalSlaHours += slaHours;

      let durationHours: number | null = null;
      if (typeof step.timeSpentMinutes === 'number' && step.timeSpentMinutes > 0) {
        durationHours = step.timeSpentMinutes / 60;
      } else if (step.completedAt && step.startDate) {
        const diff = new Date(step.completedAt).getTime() - new Date(step.startDate).getTime();
        if (Number.isFinite(diff) && diff > 0) durationHours = diff / HOUR_MS;
      } else if (step.startDate && step.status !== 'Non démarré' && step.status !== 'En attente') {
        const diff = nowMs - new Date(step.startDate).getTime();
        if (Number.isFinite(diff) && diff > 0) durationHours = diff / HOUR_MS;
      } else if ((step.slaPausedTotalMs || 0) > 0) {
        durationHours = (step.slaPausedTotalMs || 0) / HOUR_MS;
      }

      if (durationHours !== null) {
        entry.totalDurationHours += durationHours;
        entry.durationSamples += 1;
      }

      const evalSla = evaluateStepSla(step, nowMs);
      if (evalSla.level === 'red' || step.status === 'Bloqué') {
        entry.overdueCount += 1;
        const overrun = evalSla.level === 'red' ? Math.abs(evalSla.remainingMs) : 0;
        if (overrun > entry.maxOverrunMs) entry.maxOverrunMs = overrun;
      } else if (evalSla.level === 'paused') {
        entry.pausedCount += 1;
      } else if (evalSla.level === 'orange') {
        entry.atRiskCount += 1;
      }

      if (durationHours !== null && durationHours > slaHours) {
        const overrun = (durationHours - slaHours) * HOUR_MS;
        if (overrun > entry.maxOverrunMs) entry.maxOverrunMs = overrun;
      }

      if (!entry.sampleMicroStep && step.microSteps && step.microSteps.length > 0) {
        const pendingMicro = step.microSteps.find((m) => !m.isCompleted) || step.microSteps[0];
        if (pendingMicro?.title) entry.sampleMicroStep = pendingMicro.title;
      }

      map.set(key, entry);
    }
  }

  return Array.from(map.entries())
    .map(([key, e]) => {
      const avgSlaHours = Math.max(1, Math.round(e.totalSlaHours / Math.max(1, e.occurrences)));
      const avgDurationHours =
        e.durationSamples > 0 ? e.totalDurationHours / e.durationSamples : avgSlaHours * 0.5;

      let severity: SlowCriticalPointRow['severity'] = 'nominal';
      let statusLabel = 'Dans le SLA';

      if (e.overdueCount > 0 || e.maxOverrunMs > 0) {
        severity = 'critical';
        statusLabel =
          e.maxOverrunMs > 0
            ? `Retard +${formatDurationCompact(e.maxOverrunMs)}`
            : `${e.overdueCount} hors SLA`;
      } else if (e.pausedCount > 0) {
        severity = 'paused';
        statusLabel = `${e.pausedCount} pause tiers`;
      } else if (e.atRiskCount > 0 || avgDurationHours > avgSlaHours * 0.85) {
        severity = 'warning';
        statusLabel = 'Vigilance SLA';
      }

      return {
        key,
        title: e.title,
        category: e.category,
        sampleMicroStep: e.sampleMicroStep,
        occurrences: e.occurrences,
        overdueCount: e.overdueCount,
        pausedCount: e.pausedCount,
        atRiskCount: e.atRiskCount,
        avgDurationHours,
        avgDurationLabel:
          e.durationSamples > 0 ? formatDurationCompact(avgDurationHours * HOUR_MS) : `${avgSlaHours}h (cible)`,
        avgSlaHours,
        avgSlaLabel: formatDurationCompact(avgSlaHours * HOUR_MS),
        maxOverrunMs: e.maxOverrunMs,
        severity,
        statusLabel,
        objectiveIds: Array.from(e.objSet)
      };
    })
    .sort((a, b) => {
      const sevRank = (s: SlowCriticalPointRow['severity']) =>
        s === 'critical' ? 0 : s === 'paused' ? 1 : s === 'warning' ? 2 : 3;
      const rDiff = sevRank(a.severity) - sevRank(b.severity);
      if (rDiff !== 0) return rDiff;
      if (b.maxOverrunMs !== a.maxOverrunMs) return b.maxOverrunMs - a.maxOverrunMs;
      if (b.overdueCount !== a.overdueCount) return b.overdueCount - a.overdueCount;
      const ratioA = a.avgDurationHours / Math.max(1, a.avgSlaHours);
      const ratioB = b.avgDurationHours / Math.max(1, b.avgSlaHours);
      if (Math.abs(ratioB - ratioA) > 0.05) return ratioB - ratioA;
      return b.occurrences - a.occurrences;
    })
    .slice(0, 20);
}

export function extractAvailableDomains(objectives: Objective[]): string[] {
  const set = new Set<string>();
  for (const o of objectives) {
    if (o.department && o.department.trim()) set.add(o.department.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
}

export function sanitizeCsvCell(val: string | number): string {
  const s = String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeXml(val: string | number): string {
  const s = String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportSelectionToCsv(
  filename: string,
  objectives: Objective[],
  sites: Site[],
  users: User[],
  templates: WorkflowTemplate[],
  nowMs: number
): void {
  const siteMap = new Map(sites.map((s) => [s.id, s.name]));
  const userMap = new Map(users.map((u) => [u.id, u.name]));

  const header = [
    'Référence',
    'Titre',
    'Flux',
    'Domaine',
    'Site',
    'Porteur',
    'Statut',
    'Étape actuelle',
    'État SLA',
    'Attente tiers / Blocage',
    'Échéance'
  ];

  const rows = objectives.map((o) => {
    const flow = DOSSIER_FLOW_LABELS[resolveDossierCategory(o, templates)];
    const stepSummary = getActiveStepSummary(o);
    const slaDisplay = formatOperationSlaDisplay(o, nowMs);
    const pauseSummary = getObjectivePauseSummaryLabel(o, nowMs);
    const dueStr = o.dueDate ? format(new Date(o.dueDate), 'dd/MM/yyyy') : '—';

    return [
      o.internalReference || o.id,
      o.title,
      flow,
      o.department || o.type,
      siteMap.get(o.siteId) || '—',
      userMap.get(o.assigneeId) || '—',
      o.status,
      stepSummary.label,
      slaDisplay.label,
      pauseSummary,
      dueStr
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  const blob = new Blob(['\uFEFF' + [header.map(sanitizeCsvCell).join(','), ...rows].join('\r\n')], {
    type: 'text/csv;charset=utf-8;'
  });
  triggerFileDownload(blob, filename);
}

export function exportAnalysisToExcel(
  filename: string,
  periodLabel: string,
  kpis: AnalysisKpiSummary,
  flowRows: FlowComparisonRow[],
  objectives: Objective[],
  sites: Site[],
  users: User[],
  templates: WorkflowTemplate[],
  nowMs: number
): void {
  const siteMap = new Map(sites.map((s) => [s.id, s.name]));
  const userMap = new Map(users.map((u) => [u.id, u.name]));

  const makeRow = (cells: Array<string | number>) =>
    `<Row>${cells
      .map((c) => {
        const isNum = typeof c === 'number' && Number.isFinite(c);
        return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${isNum ? c : escapeXml(c)}</Data></Cell>`;
      })
      .join('')}</Row>`;

  const summaryRows = [
    makeRow(['Indicateur', 'Valeur', 'Complément / Variation']),
    makeRow(['Période analysée', periodLabel, format(new Date(nowMs), 'dd/MM/yyyy HH:mm')]),
    makeRow(['Dossiers traités / clôturés', kpis.totalCount, `${kpis.closedCount} clôturés · ${kpis.volumeDelta.label}`]),
    makeRow([
      'Respect du SLA (%)',
      kpis.slaCompliancePct !== null ? `${kpis.slaCompliancePct}%` : '—',
      `${kpis.slaCompliantCount}/${kpis.totalCount} · ${kpis.slaDelta.label}`
    ]),
    makeRow(['Temps moyen de cycle', kpis.avgCycleLabel, `Cible ${kpis.targetSlaLabel} · ${kpis.cycleDelta.label}`]),
    makeRow(['Temps cumulé attente tiers', kpis.thirdPartyWaitLabel, `${kpis.thirdPartyObjectiveIds.length} dossiers · ${kpis.thirdPartyDelta.label}`]),
    makeRow(['Taux de retard / goulots', `${kpis.delayedPct}%`, `${kpis.delayedCount} dossiers · ${kpis.delayedDelta.label}`]),
    makeRow(['', '', '']),
    makeRow(['Flux métier', 'Dossiers', 'Délai moyen vs Cible']),
    ...flowRows.map((f) => makeRow([f.label, f.count, `${f.avgCycleLabel} / cible ${f.targetSlaLabel} (${f.slaRate}% SLA)`]))
  ];

  const dossierRows = [
    makeRow(['Réf.', 'Titre', 'Flux', 'Domaine', 'Site', 'Porteur', 'Statut', 'Étape actuelle', 'SLA', 'Attente tiers']),
    ...objectives.map((o) =>
      makeRow([
        o.internalReference || o.id,
        o.title,
        DOSSIER_FLOW_LABELS[resolveDossierCategory(o, templates)],
        o.department || o.type,
        siteMap.get(o.siteId) || '—',
        userMap.get(o.assigneeId) || '—',
        o.status,
        getActiveStepSummary(o).label,
        formatOperationSlaDisplay(o, nowMs).label,
        getObjectivePauseSummaryLabel(o, nowMs)
      ])
    )
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Synthese KPI">
    <Table>${summaryRows.join('')}</Table>
  </Worksheet>
  <Worksheet ss:Name="Dossiers">
    <Table>${dossierRows.join('')}</Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerFileDownload(blob, filename);
}

export function exportAnalysisToPdf(
  filename: string,
  periodLabel: string,
  kpis: AnalysisKpiSummary,
  flowRows: FlowComparisonRow[],
  blockingRows: BlockingCauseRow[],
  slowPoints: SlowCriticalPointRow[],
  reportConfig?: ReportConfig,
  companyName = 'PUMA',
  companyInfo?: Partial<CompanyInfo>,
  options?: { filterSummary?: string; returnDoc?: boolean }
): jsPDF {
  const orientation = reportConfig?.orientation === 'landscape' ? 'l' : 'p';
  const ctx = new PdfLayoutContext(orientation, reportConfig);
  const { doc, font } = ctx;
  const resolvedCompanyInfo: Partial<CompanyInfo> = {
    name: companyInfo?.name || companyName || 'PUMA',
    sector: companyInfo?.sector,
    logo: companyInfo ? companyInfo.logo : undefined
  };
  const displayCompany = sanitizePdfText(resolvedCompanyInfo.name || 'PUMA');
  const generatedLabel = formatPdfDate(new Date().toISOString(), 'dd/MM/yyyy HH:mm');

  // --- HERO BANNER ---
  ctx.drawHeroBanner({
    eyebrow: 'RAPPORT DIRECTION · COCKPIT ANALYSES & PERFORMANCE SLA',
    title: 'Analyse de Performance & Goulots SLA',
    subtitle: [
      displayCompany,
      `Période : ${periodLabel}`,
      options?.filterSummary ? `Filtre : ${options.filterSummary}` : null
    ]
      .filter(Boolean)
      .join(' · '),
    metaRight: [
      `Période : ${periodLabel}`,
      `Généré le ${generatedLabel}`,
      `${kpis.totalCount} dossier(s) analysé(s)`,
      kpis.slaCompliancePct !== null ? `Respect SLA : ${kpis.slaCompliancePct}%` : 'Respect SLA : —'
    ],
    companyInfo: resolvedCompanyInfo
  });

  // --- 4 EXECUTIVE KPI CARDS ---
  const slaPct = kpis.slaCompliancePct;
  ctx.drawKpiRow([
    {
      label: 'Dossiers Analysés',
      value: formatPdfNumber(kpis.totalCount),
      sublabel: `${kpis.closedCount} clôturés · ${kpis.volumeDelta.label}`,
      tone: 'info'
    },
    {
      label: 'Respect du SLA',
      value: slaPct !== null ? `${slaPct}%` : '—',
      sublabel: `${kpis.slaCompliantCount}/${kpis.totalCount} · ${kpis.slaDelta.label}`,
      tone: slaPct === null ? 'neutral' : slaPct >= 80 ? 'success' : slaPct >= 60 ? 'warning' : 'danger'
    },
    {
      label: 'Temps Moyen Cycle',
      value: kpis.avgCycleLabel || '—',
      sublabel: `Cible SLA ${kpis.targetSlaLabel} · ${kpis.cycleDelta.label}`,
      tone: 'neutral'
    },
    {
      label: 'Retards & Attente Tiers',
      value: `${kpis.delayedPct}% hors SLA`,
      sublabel: `${kpis.delayedCount} retard(s) · Tiers ${kpis.thirdPartyWaitLabel}`,
      tone: kpis.delayedCount > 0 ? 'danger' : 'success'
    }
  ]);

  // --- SECTION 1: SYNTHÈSE DES INDICATEURS CLÉS (N VS N-1) ---
  ctx.drawSectionHeading(
    '1. Synthèse exécutive des indicateurs clés (N vs N-1)',
    'Comparaison consolidée par rapport à la période précédente équivalente.'
  );

  autoTable(
    doc,
    ctx.baseTableOptions({
      startY: ctx.y,
      head: [['Indicateur clé de performance', 'Valeur N', 'Détail & Variation N vs N-1']],
      body: [
        [
          'Dossiers traités / clôturés',
          formatPdfNumber(kpis.totalCount),
          sanitizePdfText(`${kpis.closedCount} clôturés · ${kpis.volumeDelta.label}`)
        ],
        [
          'Respect du SLA (%)',
          slaPct !== null ? `${slaPct}%` : '—',
          sanitizePdfText(`${kpis.slaCompliantCount}/${kpis.totalCount} conformes · ${kpis.slaDelta.label}`)
        ],
        [
          'Temps moyen de cycle',
          sanitizePdfText(kpis.avgCycleLabel),
          sanitizePdfText(`Cible SLA ${kpis.targetSlaLabel} · ${kpis.cycleDelta.label}`)
        ],
        [
          'Temps cumulé d’attente tiers',
          sanitizePdfText(kpis.thirdPartyWaitLabel),
          sanitizePdfText(`${kpis.thirdPartyObjectiveIds.length} dossier(s) impacté(s) · ${kpis.thirdPartyDelta.label}`)
        ],
        [
          'Taux de retard / goulots',
          `${kpis.delayedPct}%`,
          sanitizePdfText(`${kpis.delayedCount} dossier(s) hors SLA · ${kpis.delayedDelta.label}`)
        ]
      ],
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: orientation === 'l' ? 74 : 56 },
        1: { halign: 'center', fontStyle: 'bold', cellWidth: 32 },
        2: { cellWidth: 'auto' }
      }
    })
  );
  ctx.y = ctx.getLastTableY() + 7;

  // --- SECTION 2: PERFORMANCE PAR FLUX MÉTIER ---
  ctx.drawSectionHeading(
    '2. Performance comparée par flux métier',
    'Volume, part du portefeuille, durée moyenne de traitement et taux de respect SLA par filière.'
  );

  if (flowRows.length === 0) {
    ctx.drawCallout('neutral', 'AUCUN FLUX SUR LA PÉRIODE', [
      'Aucun dossier ne correspond aux filtres analytiques sélectionnés.'
    ]);
  } else {
    const flowHooks = buildPillTableHooks(font, (data) => {
      if (data.column.index !== 5) return null;
      const pct = parseInt(String(data.cell.raw || '0'), 10);
      const tone: SemanticTone = pct >= 80 ? 'success' : pct >= 60 ? 'warning' : 'danger';
      return { label: `${pct}%`, tone };
    });

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [['Type de flux métier', 'Volume', 'Part', 'Délai moyen', 'Cible SLA', 'Respect SLA']],
        body: flowRows.map((f) => [
          sanitizePdfText(f.label),
          formatPdfNumber(f.count),
          `${f.sharePct}%`,
          sanitizePdfText(f.avgCycleLabel),
          sanitizePdfText(f.targetSlaLabel),
          `${f.slaRate}%`
        ]),
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'center', cellWidth: 20 },
          2: { halign: 'center', cellWidth: 18 },
          3: { halign: 'center', cellWidth: 28 },
          4: { halign: 'center', cellWidth: 26 },
          5: { halign: 'center', cellWidth: 26 }
        },
        ...flowHooks
      })
    );
    ctx.y = ctx.getLastTableY() + 7;
  }

  // --- SECTION 3: CAUSES DE PAUSE & BLOCAGE ---
  ctx.drawSectionHeading(
    '3. Causes de pause tiers & blocages opérationnels',
    'Impact cumulé des suspensions SLA (Banque, Douane, Fournisseur) et motifs de blocage internes.'
  );

  if (blockingRows.length === 0) {
    ctx.drawCallout('success', 'AUCUN BLOCAGE NI PAUSE ENREGISTRÉE', [
      'Aucun incident de blocage ou de suspension SLA n’a été constaté sur la période analysée.'
    ]);
  } else {
    ctx.drawSegmentedBar(
      blockingRows.slice(0, 5).map((b, idx) => {
        const colors = [
          TONE_PALETTES.danger.solid,
          TONE_PALETTES.warning.solid,
          TONE_PALETTES.info.solid,
          TONE_PALETTES.purple.solid,
          TONE_PALETTES.neutral.solid
        ];
        return {
          label: b.label,
          count: Math.max(1, b.sharePct),
          displayValue: b.durationLabel,
          color: colors[idx % colors.length]
        };
      }),
      `Répartition par durée cumulée · ${blockingRows.length} cause(s)`
    );

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [['Cause de pause / blocage', 'Impact cumulé', 'Étapes', 'Dossiers', 'Part']],
        body: blockingRows.map((b) => [
          sanitizePdfText(b.label),
          sanitizePdfText(b.durationLabel),
          formatPdfNumber(b.stepCount),
          formatPdfNumber(b.objectiveCount),
          `${b.sharePct}%`
        ]),
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'center', fontStyle: 'bold', cellWidth: 30 },
          2: { halign: 'center', cellWidth: 20 },
          3: { halign: 'center', cellWidth: 22 },
          4: { halign: 'center', cellWidth: 18 }
        }
      })
    );
    ctx.y = ctx.getLastTableY() + 7;
  }

  // --- SECTION 4: POINTS CRITIQUES & ÉTAPES LENTES (ALWAYS PAGINATED, NEVER DROPPED) ---
  if (slowPoints.length > 0) {
    const shownSlow = slowPoints.slice(0, 15);
    ctx.drawSectionHeading(
      '4. Points critiques & étapes lentes (Goulots d’étranglement)',
      `Top ${shownSlow.length} étape(s) présentant les durées moyennes les plus élevées face à leur SLA cible.`
    );

    const slowHooks = buildPillTableHooks(font, (data) => {
      if (data.column.index !== 5) return null;
      const raw = String(data.cell.raw || '');
      const lower = raw.toLowerCase();
      const tone: SemanticTone =
        lower.includes('hors') || lower.includes('dépass') || lower.includes('crit')
          ? 'danger'
          : lower.includes('tension') || lower.includes('risque') || lower.includes('attent')
            ? 'warning'
            : 'success';
      return { label: raw, tone };
    });

    autoTable(
      doc,
      ctx.baseTableOptions({
        startY: ctx.y,
        head: [['Étape / Point critique', 'Catégorie', 'Occur.', 'Durée moy.', 'SLA cible', 'Statut']],
        body: shownSlow.map((p) => [
          sanitizePdfText(p.title),
          sanitizePdfText(p.category),
          formatPdfNumber(p.occurrences),
          sanitizePdfText(p.avgDurationLabel),
          sanitizePdfText(p.avgSlaLabel),
          sanitizePdfText(p.statusLabel)
        ]),
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { cellWidth: 28 },
          2: { halign: 'center', cellWidth: 16 },
          3: { halign: 'center', fontStyle: 'bold', cellWidth: 24 },
          4: { halign: 'center', cellWidth: 22 },
          5: { halign: 'center', cellWidth: 28 }
        },
        ...slowHooks
      })
    );
    ctx.y = ctx.getLastTableY() + 6;
  }

  ctx.finalizeChrome(
    `${displayCompany} — Analyses & Performance SLA (${periodLabel})`,
    `Généré le ${generatedLabel}`,
    `Document confidentiel — ${displayCompany} · Cockpit Analyses & Performance SLA`
  );

  doc.setProperties({
    subject: `Rapport Direction Analyses & SLA — ${periodLabel}`,
    author: displayCompany,
    creator: 'PUMA Industrial Procurement Management'
  });

  if (!options?.returnDoc) {
    presentPdf(doc, filename, reportConfig?.openMode ?? 'new_tab');
  }
  return doc;
}
