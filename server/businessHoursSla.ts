import type { BusinessRulesConfigServer } from './businessConfig.js';

export interface BusinessHoursOptions {
  enabled: boolean;
  workingDays: number[]; // 0=Sun..6=Sat
  workdayStartHour: number;
  workdayEndHour: number;
  holidayDates: Set<string>;
}

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

export function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildBusinessHoursOptions(cfg?: Partial<BusinessRulesConfigServer> | null): BusinessHoursOptions {
  const workingDays =
    Array.isArray(cfg?.workingDays) && cfg.workingDays.length > 0 ? cfg.workingDays : [0, 1, 2, 3, 4];
  const startH = typeof cfg?.workdayStartHour === 'number' ? cfg.workdayStartHour : 8;
  const endH = typeof cfg?.workdayEndHour === 'number' && cfg.workdayEndHour > startH ? cfg.workdayEndHour : 17;
  const holidayDates = new Set<string>(
    Array.isArray(cfg?.holidays) ? cfg.holidays.map((h) => h.date).filter(Boolean) : []
  );

  return {
    enabled: cfg?.businessHoursSlaEnabled !== false,
    workingDays,
    workdayStartHour: startH,
    workdayEndHour: endH,
    holidayDates
  };
}

function isWorkingDay(d: Date, opts: BusinessHoursOptions): boolean {
  if (!opts.workingDays.includes(d.getDay())) return false;
  if (opts.holidayDates.has(toLocalIsoDate(d))) return false;
  return true;
}

/**
 * Adds `hours` of SLA time starting from `startDate`.
 * When `opts.enabled` is true, advances strictly through working days and workdayStartHour..workdayEndHour,
 * skipping weekends and configured holidays.
 */
export function addBusinessHours(startDate: Date, hours: number, opts: BusinessHoursOptions): Date {
  const safeHours = Math.max(0, hours);
  if (!opts.enabled || safeHours === 0) {
    return new Date(startDate.getTime() + safeHours * HOUR_MS);
  }

  let remainingMs = safeHours * HOUR_MS;
  const cursor = new Date(startDate.getTime());
  let safetyDays = 0;

  while (remainingMs > 0 && safetyDays < 1500) {
    safetyDays += 1;
    if (!isWorkingDay(cursor, opts)) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(opts.workdayStartHour, 0, 0, 0);
      continue;
    }

    const dayStart = new Date(cursor.getTime());
    dayStart.setHours(opts.workdayStartHour, 0, 0, 0);
    const dayEnd = new Date(cursor.getTime());
    dayEnd.setHours(opts.workdayEndHour, 0, 0, 0);

    if (cursor.getTime() < dayStart.getTime()) {
      cursor.setTime(dayStart.getTime());
    }
    if (cursor.getTime() >= dayEnd.getTime()) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(opts.workdayStartHour, 0, 0, 0);
      continue;
    }

    const availableTodayMs = dayEnd.getTime() - cursor.getTime();
    if (remainingMs <= availableTodayMs) {
      cursor.setTime(cursor.getTime() + remainingMs);
      remainingMs = 0;
    } else {
      remainingMs -= availableTodayMs;
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(opts.workdayStartHour, 0, 0, 0);
    }
  }

  return cursor;
}

/**
 * Computes elapsed business milliseconds between `fromMs` and `toMs`.
 * Returns a negative value if `toMs < fromMs`.
 */
export function computeBusinessElapsedMs(fromMs: number, toMs: number, opts: BusinessHoursOptions): number {
  if (!opts.enabled) {
    return toMs - fromMs;
  }
  if (fromMs === toMs) return 0;
  const sign = toMs >= fromMs ? 1 : -1;
  const start = new Date(Math.min(fromMs, toMs));
  const end = new Date(Math.max(fromMs, toMs));

  let totalMs = 0;
  const cursor = new Date(start.getTime());
  let safetyDays = 0;

  while (cursor.getTime() < end.getTime() && safetyDays < 1500) {
    safetyDays += 1;
    if (!isWorkingDay(cursor, opts)) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(opts.workdayStartHour, 0, 0, 0);
      continue;
    }

    const dayStart = new Date(cursor.getTime());
    dayStart.setHours(opts.workdayStartHour, 0, 0, 0);
    const dayEnd = new Date(cursor.getTime());
    dayEnd.setHours(opts.workdayEndHour, 0, 0, 0);

    const segStart = Math.max(cursor.getTime(), dayStart.getTime());
    const segEnd = Math.min(end.getTime(), dayEnd.getTime());
    if (segEnd > segStart) {
      totalMs += segEnd - segStart;
    }

    cursor.setDate(cursor.getDate() + 1);
    cursor.setHours(opts.workdayStartHour, 0, 0, 0);
  }

  // Round to nearest minute to avoid floating noise
  return sign * Math.round(totalMs / MINUTE_MS) * MINUTE_MS;
}

export interface InterimDelegationRecord {
  id: string;
  delegatorId: string;
  delegateId: string;
  startDate: string;
  endDate: string;
  scopes: string[];
  reason: string;
  isActive: boolean;
}

/**
 * Resolves the effective active delegate for a given userId and business scope at `nowMs`.
 */
export function resolveActiveDelegate(
  userId: string,
  scope: string,
  delegations: InterimDelegationRecord[],
  nowMs: number = Date.now()
): InterimDelegationRecord | null {
  for (const d of delegations) {
    if (!d.isActive || d.delegatorId !== userId) continue;
    if (Array.isArray(d.scopes) && d.scopes.length > 0 && !d.scopes.includes(scope)) continue;
    const startMs = new Date(d.startDate).getTime();
    const endDateObj = new Date(d.endDate);
    // Include entire end day when ISO date is YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(d.endDate)) {
      endDateObj.setHours(23, 59, 59, 999);
    }
    const endMs = endDateObj.getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && nowMs >= startMs && nowMs <= endMs) {
      return d;
    }
  }
  return null;
}
