import React from 'react';
import { BarChart3, FileText, PauseCircle, Wallet } from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { PerformanceDashboard } from '../PerformanceDashboard';
import { PerformanceInsights } from '../admin/PerformanceInsights';
import { formatDurationCompact } from '../../lib/slaUtils';

interface ProcurementSnapshot {
  pausedCount: number;
  totalPausedMs: number;
  partyBreakdown: Record<'Banque' | 'Douane' | 'Fournisseur', number>;
  currencies: Array<{ currency: string; amount: number }>;
  pricedCount: number;
  localCount: number;
  comexCount: number;
}

interface PerformanceAnalyticsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  isManager: boolean;
  privacyMode: boolean;
  procurementSnapshot: ProcurementSnapshot;
  onExportComexPdf: () => void;
}

/**
 * Full-height slide-out drawer hosting deep SLA analytics, inter-site benchmarking,
 * financial committed volume, third-party SLA pauses, and COMEX PDF export—keeping
 * the main 100vh Dashboard cockpit uncluttered while preserving 100% of business analytics.
 */
export function PerformanceAnalyticsDrawer({
  isOpen,
  onClose,
  isManager,
  privacyMode,
  procurementSnapshot,
  onExportComexPdf
}: PerformanceAnalyticsDrawerProps) {
  const maskClass = privacyMode ? 'privacy-mask' : '';

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      headerLeft={
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/14 text-violet-600">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Pilotage Performance, SLA & Volume engagé"
      subtitle="Temps de cycle, benchmarking inter-sites, pauses tiers et exposition financière"
      headerRight={
        isManager ? (
          <Button type="button" variant="outline" size="sm" onClick={onExportComexPdf}>
            <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
            PDF COMEX
          </Button>
        ) : undefined
      }
      bodyClassName="p-5 space-y-5"
    >
      {/* Executive Procurement Strip: Third-party SLA Pause + Active Committed Volume */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="liquid-surface rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">En attente tiers (Pause SLA)</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
              <PauseCircle className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className={`text-2xl font-semibold text-blue-600 ${maskClass}`}>
              {procurementSnapshot.pausedCount}
            </span>
            <span className="text-xs text-slate-400">
              dossier{procurementSnapshot.pausedCount > 1 ? 's' : ''} ·{' '}
              {procurementSnapshot.totalPausedMs > 0
                ? `${formatDurationCompact(procurementSnapshot.totalPausedMs)} gelées`
                : '0h gelées'}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] tabular-nums">
            <Badge variant="outline" className="text-[10px]">
              Banque : {procurementSnapshot.partyBreakdown.Banque}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              Douane : {procurementSnapshot.partyBreakdown.Douane}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              Fournisseur : {procurementSnapshot.partyBreakdown.Fournisseur}
            </Badge>
          </div>
        </div>

        <div className="liquid-surface rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Volume engagé actif</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className={`mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums ${maskClass}`}>
            {procurementSnapshot.currencies.length === 0 ? (
              <span className="text-base font-semibold text-slate-300">Aucun montant chiffré</span>
            ) : (
              procurementSnapshot.currencies.slice(0, 3).map((entry, idx) => (
                <span
                  key={entry.currency}
                  className={idx === 0 ? 'text-2xl font-semibold text-slate-50' : 'text-sm font-semibold text-slate-300'}
                >
                  {new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(entry.amount)}{' '}
                  <span className="text-xs font-medium text-slate-400">{entry.currency}</span>
                </span>
              ))
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
            <span>{procurementSnapshot.pricedCount} dossier(s) chiffré(s)</span>
            <span>·</span>
            <span>Local : {procurementSnapshot.localCount}</span>
            <span>·</span>
            <span>COMEX : {procurementSnapshot.comexCount}</span>
          </div>
        </div>
      </div>

      {/* Preserved Deep Performance Components */}
      <PerformanceDashboard />
      {isManager && <PerformanceInsights />}
    </Drawer>
  );
}
