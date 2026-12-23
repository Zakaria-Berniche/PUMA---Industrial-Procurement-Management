import crypto from 'crypto';
import { addBusinessHours, buildBusinessHoursOptions } from './businessHoursSla.js';
import type { BusinessRulesConfigServer } from './businessConfig.js';
import {
  buildTaskSearchText,
  normalizeDescription,
  normalizeForSearch,
  normalizeOperationTitle,
  type InputGovernanceConfig
} from './textNormalization.js';

export type ServerRecurrenceFrequency = 'Quotidien' | 'Hebdomadaire' | 'Mensuel' | 'Annuel';

export interface ServerRecurrenceConfig {
  frequency: ServerRecurrenceFrequency;
  interval: number;
  dayOfMonth?: number;
  dayOfWeek?: number;
  monthOfYear?: number;
  nextGenerationDate: string;
  lastGeneratedDate?: string;
  endDate?: string;
  maxOccurrences?: number;
  generatedCount?: number;
  appendPeriodToTitle?: boolean;
  durationDays?: number;
  isActive: boolean;
}

export interface ServerDuplicateOptions {
  title?: string;
  startDate?: string;
  dueDate?: string;
  siteId?: string;
  assigneeId?: string;
  managerId?: string;
  priority?: 'Faible' | 'Normale' | 'Haute' | 'Urgent';
  includeWorkflow?: boolean;
  includeFinancials?: boolean;
  includeTags?: boolean;
  includeCustomFields?: boolean;
}

export interface GenericStep {
  id: string;
  templateCode?: string;
  title: string;
  description?: string;
  category?: string;
  serviceRole?: string;
  type: string;
  customType?: string;
  assigneeId?: string;
  validatorId?: string;
  delegateId?: string;
  observerIds?: string[];
  role?: string;
  raciRole?: string;
  status: string;
  isValidationRequired: boolean;
  isMandatory?: boolean;
  isCritical?: boolean;
  requireNote?: boolean;
  requirePhoto?: boolean;
  dueDate?: string;
  startDate?: string;
  completedAt?: string;
  slaHours?: number;
  slaPausedAt?: string;
  slaPausedTotalMs?: number;
  waitingThirdParty?: string;
  timeSpentMinutes?: number;
  comparisonMatrixId?: string;
  blockingReason?: string;
  blockingComment?: string;
  microSteps: Array<{
    id: string;
    title: string;
    isCompleted: boolean;
    completedAt?: string;
    completedBy?: string;
  }>;
  stepData?: Record<string, unknown>;
  order: number;
  parentId?: string;
}

export interface GenericBlock {
  id: string;
  title: string;
  type: string;
  customType?: string;
  status: string;
  order: number;
  tasks: GenericStep[];
  slaHours?: number;
  completedAt?: string;
  startedAt?: string;
}

export interface GenericTaskRecord {
  id: string;
  title: string;
  description: string;
  siteId: string;
  department: string;
  assigneeId: string;
  managerId: string;
  priority: 'Faible' | 'Normale' | 'Haute' | 'Urgent';
  status: string;
  type: string;
  customType?: string;
  healthStatus: string;
  riskScore: number;
  riskLevel: string;
  complexityScore: string;
  totalSlaHours?: number;
  totalTimeSpentMinutes?: number;
  startDate: string;
  dueDate: string;
  createdAt: string;
  completedAt?: string;
  workflowTemplateId?: string;
  templateCode?: string;
  validatorId?: string;
  delegateId?: string;
  observerIds?: string[];
  supplierRating?: number;
  blocks: GenericBlock[];
  workflow: GenericStep[];
  supplierId?: string;
  supplierName?: string;
  quoteNumber?: string;
  initialEstimateAmount?: number;
  quoteAmount?: number;
  currency?: string;
  internalReference?: string;
  frameworkContractId?: string;
  budgetCategory?: 'OPEX' | 'CAPEX';
  parentObjectiveId?: string;
  paymentBlocked?: boolean;
  waiver?: Record<string, unknown>;
  comexData?: Record<string, unknown>;
  receptions?: unknown[];
  threeWayMatch?: Record<string, unknown>;
  retentionGuarantee?: Record<string, unknown>;
  erpSync?: Record<string, unknown>;
  tags?: string[];
  initialComment?: string;
  customFields: Record<string, string>;
  comments: Array<{ id: string; userId: string; taskId?: string; content?: string; createdAt?: string; stepId?: string }>;
  auditLog: Array<{
    id: string;
    timestamp: string;
    userId: string;
    userName: string;
    action: string;
    details: string;
    oldValue?: string;
    newValue?: string;
  }>;
  attachments: unknown[];
  dependencies: string[];
  recurrenceSourceId?: string;
  recurrence?: ServerRecurrenceConfig;
}

const FRENCH_MONTHS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre'
] as const;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/**
 * Clamps a day-of-month (1..31) to the actual last calendar day of `(year, monthIndex0)`.
 * Example: clampDayInMonth(2027, 1, 31) -> 28 (Feb 28, 2027, never March 3).
 */
export function clampDayInMonth(year: number, monthIndex0: number, targetDay: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  return Math.min(Math.max(1, Math.floor(targetDay)), lastDay);
}

/**
 * Builds an ISO timestamp anchored at 06:00:00.000Z (07:00 CET/WAT Algeria & France),
 * guaranteeing the scheduled operation is ready before 08:00 business hours and preserving
 * the calendar date across standard timezones.
 */
function makeUtcScheduleDate(year: number, monthIndex0: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex0, day, 6, 0, 0, 0));
}

function parseDateParts(isoOrDate: string | Date): { year: number; month0: number; day: number } | null {
  if (isoOrDate instanceof Date) {
    if (Number.isNaN(isoOrDate.getTime())) return null;
    return {
      year: isoOrDate.getUTCFullYear(),
      month0: isoOrDate.getUTCMonth(),
      day: isoOrDate.getUTCDate()
    };
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate.trim());
  if (m) {
    return { year: Number(m[1]), month0: Number(m[2]) - 1, day: Number(m[3]) };
  }
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getUTCFullYear(),
    month0: parsed.getUTCMonth(),
    day: parsed.getUTCDate()
  };
}

/**
 * Computes the next scheduled ISO date strictly AFTER `referenceMs` (or advancing from `anchorDateIso`
 * when stepping forward after an execution) according to frequency, interval, dayOfMonth/dayOfWeek/monthOfYear.
 */
export function computeNextOccurrenceDate(
  rule: Pick<ServerRecurrenceConfig, 'frequency' | 'interval' | 'dayOfMonth' | 'dayOfWeek' | 'monthOfYear'>,
  referenceMs: number,
  options?: { fromAnchorIso?: string; allowSameDay?: boolean }
): string {
  const interval = Math.max(1, Math.min(365, Math.floor(rule.interval || 1)));
  const refDate = new Date(referenceMs);
  const refParts = parseDateParts(refDate)!;
  const thresholdMs = options?.allowSameDay
    ? Date.UTC(refParts.year, refParts.month0, refParts.day, 0, 0, 0, 0) - 1
    : referenceMs;

  if (options?.fromAnchorIso) {
    const anchor = parseDateParts(options.fromAnchorIso);
    if (anchor) {
      let candidate: Date;
      switch (rule.frequency) {
        case 'Quotidien': {
          candidate = new Date(Date.UTC(anchor.year, anchor.month0, anchor.day + interval, 6, 0, 0, 0));
          while (candidate.getTime() <= thresholdMs) {
            candidate = new Date(candidate.getTime() + interval * DAY_MS);
          }
          return candidate.toISOString();
        }
        case 'Hebdomadaire': {
          const targetDow =
            typeof rule.dayOfWeek === 'number' && rule.dayOfWeek >= 0 && rule.dayOfWeek <= 6
              ? rule.dayOfWeek
              : new Date(Date.UTC(anchor.year, anchor.month0, anchor.day)).getUTCDay();
          const base = makeUtcScheduleDate(anchor.year, anchor.month0, anchor.day);
          const diff = (targetDow - base.getUTCDay() + 7) % 7;
          candidate = new Date(base.getTime() + (diff === 0 ? interval * 7 : diff) * DAY_MS);
          while (candidate.getTime() <= thresholdMs) {
            candidate = new Date(candidate.getTime() + interval * 7 * DAY_MS);
          }
          return candidate.toISOString();
        }
        case 'Mensuel': {
          const targetDom = rule.dayOfMonth ?? anchor.day;
          let totalMonths = anchor.year * 12 + anchor.month0 + interval;
          for (let guard = 0; guard < 1200; guard++) {
            const y = Math.floor(totalMonths / 12);
            const m0 = totalMonths % 12;
            candidate = makeUtcScheduleDate(y, m0, clampDayInMonth(y, m0, targetDom));
            if (candidate.getTime() > thresholdMs) return candidate.toISOString();
            totalMonths += interval;
          }
          return makeUtcScheduleDate(refParts.year, refParts.month0 + 1, clampDayInMonth(refParts.year, refParts.month0 + 1, targetDom)).toISOString();
        }
        case 'Annuel': {
          const targetMonth0 = (rule.monthOfYear ?? anchor.month0 + 1) - 1;
          const targetDom = rule.dayOfMonth ?? anchor.day;
          let y = anchor.year + interval;
          for (let guard = 0; guard < 200; guard++) {
            candidate = makeUtcScheduleDate(y, targetMonth0, clampDayInMonth(y, targetMonth0, targetDom));
            if (candidate.getTime() > thresholdMs) return candidate.toISOString();
            y += interval;
          }
          return makeUtcScheduleDate(refParts.year + 1, targetMonth0, clampDayInMonth(refParts.year + 1, targetMonth0, targetDom)).toISOString();
        }
      }
    }
  }

  // Fresh computation relative to referenceMs
  switch (rule.frequency) {
    case 'Quotidien': {
      let candidate = makeUtcScheduleDate(refParts.year, refParts.month0, refParts.day);
      if (candidate.getTime() <= thresholdMs) {
        candidate = new Date(candidate.getTime() + interval * DAY_MS);
      }
      return candidate.toISOString();
    }
    case 'Hebdomadaire': {
      const targetDow =
        typeof rule.dayOfWeek === 'number' && rule.dayOfWeek >= 0 && rule.dayOfWeek <= 6
          ? rule.dayOfWeek
          : refDate.getUTCDay();
      const base = makeUtcScheduleDate(refParts.year, refParts.month0, refParts.day);
      const delta = (targetDow - base.getUTCDay() + 7) % 7;
      let candidate = new Date(base.getTime() + delta * DAY_MS);
      if (candidate.getTime() <= thresholdMs) {
        candidate = new Date(candidate.getTime() + interval * 7 * DAY_MS);
      }
      return candidate.toISOString();
    }
    case 'Mensuel': {
      const targetDom = rule.dayOfMonth ?? 1;
      let totalMonths = refParts.year * 12 + refParts.month0;
      for (let guard = 0; guard < 1200; guard++) {
        const y = Math.floor(totalMonths / 12);
        const m0 = totalMonths % 12;
        const candidate = makeUtcScheduleDate(y, m0, clampDayInMonth(y, m0, targetDom));
        if (candidate.getTime() > thresholdMs) return candidate.toISOString();
        totalMonths += interval;
      }
      return makeUtcScheduleDate(refParts.year, refParts.month0 + 1, 1).toISOString();
    }
    case 'Annuel': {
      const targetMonth0 = (rule.monthOfYear ?? 1) - 1;
      const targetDom = rule.dayOfMonth ?? 1;
      let y = refParts.year;
      for (let guard = 0; guard < 200; guard++) {
        const candidate = makeUtcScheduleDate(y, targetMonth0, clampDayInMonth(y, targetMonth0, targetDom));
        if (candidate.getTime() > thresholdMs) return candidate.toISOString();
        y += interval;
      }
      return makeUtcScheduleDate(refParts.year + 1, targetMonth0, clampDayInMonth(refParts.year + 1, targetMonth0, targetDom)).toISOString();
    }
  }
}

/**
 * Strips any previously appended period or "(Copie)" suffix so repeated clones/occurrences
 * stay clean and readable.
 */
export function stripGeneratedTitleSuffix(title: string): string {
  return title
    .replace(/\s*\(Copie(?:\s+\d+)?\)\s*$/i, '')
    .replace(
      /\s*[—–-]\s*(?:(?:Janvier|Février|Mars|Avril|Mai|Juin|Juillet|Août|Septembre|Octobre|Novembre|Décembre)\s+\d{4}|Sem\.\s*\d{1,2}\/\d{4}|\d{2}\/\d{2}\/\d{4}|\d{4})\s*$/i,
      ''
    )
    .trim();
}

export function formatPeriodLabel(frequency: ServerRecurrenceFrequency, isoDate: string): string {
  const parts = parseDateParts(isoDate);
  if (!parts) return '';
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month0 + 1).padStart(2, '0');
  switch (frequency) {
    case 'Mensuel':
      return `${FRENCH_MONTHS[parts.month0]} ${parts.year}`;
    case 'Annuel':
      return `${parts.year}`;
    case 'Hebdomadaire': {
      const d = new Date(Date.UTC(parts.year, parts.month0, parts.day));
      const dayNum = d.getUTCDay() || 7;
      d.setUTCDate(d.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
      return `Sem. ${String(weekNo).padStart(2, '0')}/${d.getUTCFullYear()}`;
    }
    case 'Quotidien':
      return `${dd}/${mm}/${parts.year}`;
  }
}

export function buildBoundedTitleWithSuffix(baseTitle: string, suffix: string, maxLength: number): string {
  const cleanBase = stripGeneratedTitleSuffix(baseTitle) || baseTitle.trim();
  const limit = Math.max(20, maxLength || 120);
  if (!suffix) return cleanBase.slice(0, limit).trim();
  const maxBaseLen = Math.max(8, limit - suffix.length);
  const clippedBase = cleanBase.length > maxBaseLen ? cleanBase.slice(0, maxBaseLen).trimEnd() : cleanBase;
  return `${clippedBase}${suffix}`.trim();
}

/**
 * Resets workflow blocks & steps for a freshly duplicated or auto-generated operation:
 * - Generates brand-new unique IDs for every block, step, and micro-step
 * - Resets statuses (block 0 Active, others Locked; all steps Non démarré; all microSteps unchecked)
 * - Strips execution state (completedAt, blockingReason, third-party pauses, stepData transactional forms)
 * - Recalculates sequential SLA startDate/dueDate from `startIso` using business hours if enabled
 */
export function resetAndScheduleBlocksForClone(
  sourceBlocks: GenericBlock[],
  startIso: string,
  businessCfg?: Partial<BusinessRulesConfigServer> | null
): { blocks: GenericBlock[]; totalSlaHours: number; finalDueDateIso: string } {
  const bhOpts = buildBusinessHoursOptions(businessCfg);
  const startDateObj = new Date(startIso);
  let cursorMs = Number.isNaN(startDateObj.getTime()) ? Date.now() : startDateObj.getTime();
  let totalSlaHours = 0;

  const blocks: GenericBlock[] = (sourceBlocks || []).map((block, bIdx) => {
    const blockStartMs = cursorMs;
    let blockSla = 0;
    const newBlockId = `block_${Date.now()}_${bIdx}_${crypto.randomBytes(3).toString('hex')}`;

    const tasks: GenericStep[] = (block.tasks || []).map((step, tIdx) => {
      const hours = typeof step.slaHours === 'number' && step.slaHours >= 0 ? step.slaHours : 24;
      const stepStartMs = cursorMs;
      const stepDueDate = bhOpts.enabled
        ? addBusinessHours(new Date(stepStartMs), hours, bhOpts)
        : new Date(stepStartMs + hours * HOUR_MS);
      const stepDueMs = stepDueDate.getTime();
      cursorMs = stepDueMs;
      blockSla += hours;
      totalSlaHours += hours;

      const newStepId = `task_${Date.now()}_${bIdx}_${tIdx}_${crypto.randomBytes(3).toString('hex')}`;
      return {
        id: newStepId,
        ...(step.templateCode ? { templateCode: step.templateCode } : {}),
        title: step.title,
        ...(step.description ? { description: step.description } : {}),
        ...(step.category ? { category: step.category } : {}),
        ...(step.serviceRole ? { serviceRole: step.serviceRole } : {}),
        type: step.type,
        ...(step.customType ? { customType: step.customType } : {}),
        ...(step.assigneeId ? { assigneeId: step.assigneeId } : {}),
        ...(step.validatorId ? { validatorId: step.validatorId } : {}),
        ...(step.delegateId ? { delegateId: step.delegateId } : {}),
        ...(Array.isArray(step.observerIds) && step.observerIds.length > 0 ? { observerIds: [...step.observerIds] } : {}),
        ...(step.role ? { role: step.role } : {}),
        ...(step.raciRole ? { raciRole: step.raciRole } : {}),
        status: 'Non démarré',
        isValidationRequired: Boolean(step.isValidationRequired),
        ...(step.isMandatory !== undefined ? { isMandatory: step.isMandatory } : {}),
        ...(step.isCritical !== undefined ? { isCritical: step.isCritical } : {}),
        ...(step.requireNote !== undefined ? { requireNote: step.requireNote } : {}),
        ...(step.requirePhoto !== undefined ? { requirePhoto: step.requirePhoto } : {}),
        slaHours: hours,
        startDate: new Date(stepStartMs).toISOString(),
        dueDate: new Date(stepDueMs).toISOString(),
        microSteps: (step.microSteps || []).map((ms, mIdx) => ({
          id: `ms_${Date.now()}_${bIdx}_${tIdx}_${mIdx}_${crypto.randomBytes(2).toString('hex')}`,
          title: ms.title,
          isCompleted: false
        })),
        order: tIdx
      };
    });

    return {
      id: newBlockId,
      title: block.title,
      type: block.type,
      ...(block.customType ? { customType: block.customType } : {}),
      status: bIdx === 0 ? 'Active' : 'Locked',
      order: bIdx,
      slaHours: blockSla,
      ...(bIdx === 0 ? { startedAt: new Date(blockStartMs).toISOString() } : {}),
      tasks
    };
  });

  return {
    blocks,
    totalSlaHours,
    finalDueDateIso: new Date(cursorMs).toISOString()
  };
}

export function computeOriginalDurationDays(source: Pick<GenericTaskRecord, 'startDate' | 'dueDate' | 'totalSlaHours'>): number {
  const sMs = source.startDate ? new Date(source.startDate).getTime() : NaN;
  const dMs = source.dueDate ? new Date(source.dueDate).getTime() : NaN;
  if (Number.isFinite(sMs) && Number.isFinite(dMs) && dMs > sMs) {
    return Math.max(1, Math.min(3650, Math.round((dMs - sMs) / DAY_MS)));
  }
  if (typeof source.totalSlaHours === 'number' && source.totalSlaHours > 0) {
    return Math.max(1, Math.ceil(source.totalSlaHours / 24));
  }
  return 7;
}

function sanitizeComexConfigForClone(comexData?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!comexData || typeof comexData !== 'object') return undefined;
  const kept: Record<string, unknown> = {};
  for (const key of ['incoterm', 'hsCode', 'paymentMode', 'bankName', 'forwarderName', 'portName', 'freePortDays', 'dailyDemurrageDZD']) {
    if (comexData[key] !== undefined) kept[key] = comexData[key];
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/**
 * Builds a clean cloned operation from a source operation (used by both manual duplication
 * and automated recurring generation). Guarantees zero stale execution state and never
 * copies an active `recurrence` rule onto the clone (preventing self-replication loops).
 */
export function buildClonedTaskRecord(params: {
  source: GenericTaskRecord;
  mode: 'duplicate' | 'recurrence';
  nowMs?: number;
  actor: { id: string; name: string };
  govCfg: InputGovernanceConfig;
  businessCfg?: Partial<BusinessRulesConfigServer> | null;
  options?: ServerDuplicateOptions;
  scheduledDateIso?: string;
}): { task: GenericTaskRecord; searchTitle: string; searchText: string } {
  const { source, mode, actor, govCfg, businessCfg, options, scheduledDateIso } = params;
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const includeWorkflow = options?.includeWorkflow !== false;
  const includeFinancials = options?.includeFinancials !== false;
  const includeTags = options?.includeTags !== false;
  const includeCustomFields = options?.includeCustomFields !== false;

  const startIso =
    options?.startDate && !Number.isNaN(new Date(options.startDate).getTime())
      ? new Date(options.startDate).toISOString()
      : scheduledDateIso && !Number.isNaN(new Date(scheduledDateIso).getTime())
        ? new Date(scheduledDateIso).toISOString()
        : nowIso;

  const durationDays =
    mode === 'recurrence' && source.recurrence?.durationDays
      ? Math.max(1, source.recurrence.durationDays)
      : computeOriginalDurationDays(source);

  const scheduled = includeWorkflow
    ? resetAndScheduleBlocksForClone(source.blocks || [], startIso, businessCfg)
    : { blocks: [], totalSlaHours: 0, finalDueDateIso: new Date(new Date(startIso).getTime() + durationDays * DAY_MS).toISOString() };

  let dueIso: string;
  if (options?.dueDate && !Number.isNaN(new Date(options.dueDate).getTime())) {
    const parsedDue = new Date(options.dueDate);
    dueIso = parsedDue.getTime() >= new Date(startIso).getTime() ? parsedDue.toISOString() : startIso;
  } else {
    dueIso = new Date(new Date(startIso).getTime() + durationDays * DAY_MS).toISOString();
  }

  let rawTitle: string;
  if (options?.title && options.title.trim()) {
    rawTitle = options.title.trim();
  } else if (mode === 'recurrence') {
    const shouldAppend = source.recurrence?.appendPeriodToTitle !== false;
    const periodSuffix =
      shouldAppend && source.recurrence
        ? ` — ${formatPeriodLabel(source.recurrence.frequency, startIso)}`
        : '';
    rawTitle = buildBoundedTitleWithSuffix(source.title, periodSuffix, govCfg.titleMaxLength);
  } else {
    rawTitle = buildBoundedTitleWithSuffix(source.title, ' (Copie)', govCfg.titleMaxLength);
  }

  const normalizedTitle = normalizeOperationTitle(rawTitle, govCfg).value || rawTitle;
  const rawDesc =
    source.description && source.description.trim().length >= (govCfg.descriptionRequired ? govCfg.descriptionMinLength : 0)
      ? source.description
      : source.description?.trim()
        ? source.description.trim()
        : mode === 'recurrence'
          ? `Opération générée automatiquement depuis la règle récurrente « ${source.title} ».`
          : `Opération dupliquée depuis « ${source.title} ».`;
  const normalizedDesc = normalizeDescription(rawDesc, govCfg).value || rawDesc;

  const newId =
    mode === 'recurrence'
      ? `obj_rec_${nowMs}_${crypto.randomBytes(3).toString('hex')}`
      : `obj_dup_${nowMs}_${crypto.randomBytes(3).toString('hex')}`;

  const clonedComex = includeFinancials ? sanitizeComexConfigForClone(source.comexData) : undefined;

  const auditEntry =
    mode === 'recurrence'
      ? {
          id: `log_rec_${nowMs}_${crypto.randomBytes(2).toString('hex')}`,
          timestamp: nowIso,
          userId: actor.id,
          userName: actor.name,
          action: 'CRÉATION_AUTO',
          details: `Opération générée automatiquement (${source.recurrence?.frequency || 'Récurrence'}) depuis « ${source.title} » (#${source.id.slice(-6).toUpperCase()})`
        }
      : {
          id: `log_dup_${nowMs}_${crypto.randomBytes(2).toString('hex')}`,
          timestamp: nowIso,
          userId: actor.id,
          userName: actor.name,
          action: 'DUPLICATION',
          details: `Opération dupliquée depuis « ${source.title} » (#${source.id.slice(-6).toUpperCase()})`
        };

  const cloned: GenericTaskRecord = {
    id: newId,
    title: normalizedTitle,
    description: normalizedDesc,
    siteId: options?.siteId || source.siteId,
    department: source.department,
    assigneeId: options?.assigneeId || source.assigneeId,
    managerId: options?.managerId !== undefined ? options.managerId : source.managerId,
    priority: options?.priority || source.priority,
    status: 'Nouveau',
    type: source.type,
    ...(source.customType ? { customType: source.customType } : {}),
    healthStatus: 'Stable',
    riskScore: 0,
    riskLevel: 'Faible',
    complexityScore: source.complexityScore || 'Simple',
    totalSlaHours: scheduled.totalSlaHours || source.totalSlaHours,
    startDate: startIso,
    dueDate: dueIso,
    createdAt: nowIso,
    ...(source.workflowTemplateId ? { workflowTemplateId: source.workflowTemplateId } : {}),
    ...(source.templateCode ? { templateCode: source.templateCode } : {}),
    ...(source.validatorId ? { validatorId: source.validatorId } : {}),
    ...(source.delegateId ? { delegateId: source.delegateId } : {}),
    ...(Array.isArray(source.observerIds) && source.observerIds.length > 0
      ? { observerIds: [...source.observerIds] }
      : {}),
    blocks: scheduled.blocks,
    workflow: scheduled.blocks.flatMap((b) => b.tasks),
    ...(includeFinancials && source.supplierId ? { supplierId: source.supplierId } : {}),
    ...(includeFinancials && source.supplierName ? { supplierName: source.supplierName } : {}),
    ...(includeFinancials && typeof source.initialEstimateAmount === 'number'
      ? { initialEstimateAmount: source.initialEstimateAmount }
      : {}),
    ...(includeFinancials && typeof source.quoteAmount === 'number' ? { quoteAmount: source.quoteAmount } : {}),
    ...(includeFinancials && source.currency ? { currency: source.currency } : {}),
    ...(includeFinancials && source.frameworkContractId ? { frameworkContractId: source.frameworkContractId } : {}),
    ...(includeFinancials && source.budgetCategory ? { budgetCategory: source.budgetCategory } : {}),
    ...(clonedComex ? { comexData: clonedComex } : {}),
    parentObjectiveId: source.id,
    ...(mode === 'recurrence' ? { recurrenceSourceId: source.id } : {}),
    ...(includeTags && Array.isArray(source.tags) && source.tags.length > 0 ? { tags: [...source.tags] } : {}),
    ...(source.initialComment ? { initialComment: source.initialComment } : {}),
    customFields: includeCustomFields ? { ...(source.customFields || {}) } : {},
    comments: [],
    auditLog: [auditEntry],
    attachments: [],
    dependencies: []
  };

  const searchTitle = normalizeForSearch(cloned.title);
  const searchText = buildTaskSearchText({
    title: cloned.title,
    description: cloned.description,
    id: cloned.id,
    internalReference: cloned.internalReference,
    supplierName: cloned.supplierName,
    quoteNumber: cloned.quoteNumber,
    department: cloned.department,
    type: cloned.type,
    customType: cloned.customType,
    tags: cloned.tags
  });

  return { task: cloned, searchTitle, searchText };
}
