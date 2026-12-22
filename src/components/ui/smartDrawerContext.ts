import { createContext, useContext } from 'react';
import { format, isValid } from 'date-fns';
import { fr } from 'date-fns/locale';

export type SmartDrawerVisualState = 'dormant' | 'active' | 'critical';

export interface SmartDrawerMeta {
  id: string;
  state: SmartDrawerVisualState;
  heavy: boolean;
  defaultOpen?: boolean;
}

export interface SmartDrawerGroupContextValue {
  isDrawerOpen: (id: string) => boolean | undefined;
  registerDrawer: (meta: SmartDrawerMeta) => () => void;
  updateDrawerMeta: (meta: SmartDrawerMeta) => void;
  toggleDrawer: (id: string, nextOpen: boolean) => void;
  collapseAll: () => void;
  expandActive: () => void;
  openCount: number;
  activeCount: number;
  criticalCount: number;
  totalCount: number;
}

export const SmartDrawerGroupContext = createContext<SmartDrawerGroupContextValue | null>(null);

export function useSmartDrawerGroup(): SmartDrawerGroupContextValue | null {
  return useContext(SmartDrawerGroupContext);
}

/**
 * Formats an ISO string, Date, or pre-formatted label into a compact reduced-noise timestamp.
 */
export function formatSmartTimestamp(value?: string | Date | null): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // Allow pre-formatted compact labels (e.g. "Il y a 10 min", "48h", "Aujourd'hui")
    const looksIsoOrDate = /^\d{4}-\d{2}-\d{2}/.test(trimmed) || !Number.isNaN(Date.parse(trimmed));
    if (!looksIsoOrDate) return trimmed;
    const parsed = new Date(trimmed);
    if (!isValid(parsed)) return trimmed;
    return formatRelativeOrShortDate(parsed);
  }
  if (!isValid(value)) return null;
  return formatRelativeOrShortDate(value);
}

function formatRelativeOrShortDate(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const absMs = Math.abs(diffMs);

  // Future timestamps (e.g. deadlines) show crisp calendar date/time
  if (diffMs < -60_000) {
    return format(date, 'dd MMM · HH:mm', { locale: fr });
  }
  if (absMs < 60_000) return 'À l’instant';
  const mins = Math.floor(absMs / 60_000);
  if (mins < 60) return `Il y a ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Il y a ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return format(date, 'dd MMM · HH:mm', { locale: fr });
  return format(date, 'dd MMM yyyy', { locale: fr });
}
