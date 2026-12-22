import React from 'react';
import { Activity, BarChart3, FileText, PauseCircle, TrendingUp, Wallet } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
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

interface PerformanceAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isManager: boolean;
  privacyMode: boolean;
  procurementSnapshot: ProcurementSnapshot;
  onExportComexPdf: () => void;
}

/**
 * Full-Screen XL Modal hosting deep SLA analytics, inter-site benchmarking,
 * financial committed volume, and third-party SLA pauses using State-Driven SmartDrawers.
 * Only one heavy analytics drawer stays open at a time to eliminate infinite scrolling.
 */
export function PerformanceAnalyticsModal({
  isOpen,
  onClose,
  isManager,
  privacyMode,
  procurementSnapshot,
  onExportComexPdf
}: PerformanceAnalyticsModalProps) {
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const primaryCurrencySummary =
    procurementSnapshot.currencies.length > 0
      ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(
          procurementSnapshot.currencies[0].amount
        )} ${procurementSnapshot.currencies[0].currency}`
      : 'Aucun montant chiffré';

  const pauseLastStep =
    procurementSnapshot.pausedCount > 0
      ? `${procurementSnapshot.pausedCount} dossier(s) · ${formatDurationCompact(procurementSnapshot.totalPausedMs)} gelées`
      : 'Aucune pause SLA tiers en cours';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      testId="performance-analytics-modal"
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
      bodyClassName="flex flex-col p-0 overflow-hidden"
    >
      <SmartDrawerGroup className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SmartDrawerToolbar />

        <div className="flex-1 space-y-3 overflow-y-auto p-6 custom-scrollbar">
          {/* 1. Third-Party SLA Pauses SmartDrawer (Critical if pauses > 0, Dormant when 0) */}
          <SmartDrawer
            id="perf-pauses"
            title="En attente tiers (Pause SLA)"
            icon={<PauseCircle className="h-3.5 w-3.5" />}
            hasAlert={procurementSnapshot.pausedCount > 0}
            alertLabel="Pause SLA"
            lastStep={pauseLastStep}
            totalItems={procurementSnapshot.pausedCount}
            bodyClassName="p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-baseline gap-2 tabular-nums">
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
              <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                <Badge variant="outline">Banque : {procurementSnapshot.partyBreakdown.Banque}</Badge>
                <Badge variant="outline">Douane : {procurementSnapshot.partyBreakdown.Douane}</Badge>
                <Badge variant="outline">Fournisseur : {procurementSnapshot.partyBreakdown.Fournisseur}</Badge>
              </div>
            </div>
          </SmartDrawer>

          {/* 2. Committed Financial Volume SmartDrawer */}
          <SmartDrawer
            id="perf-volume"
            title="Volume engagé actif"
            icon={<Wallet className="h-3.5 w-3.5" />}
            hasChange={procurementSnapshot.pricedCount > 0}
            lastStep={<span className={maskClass}>{primaryCurrencySummary}</span>}
            totalItems={procurementSnapshot.pricedCount}
            seenKey="perf:volume"
            changeFingerprint={`${procurementSnapshot.pricedCount}:${primaryCurrencySummary}`}
            bodyClassName="p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className={`flex flex-wrap items-baseline gap-x-5 gap-y-1 tabular-nums ${maskClass}`}>
                {procurementSnapshot.currencies.length === 0 ? (
                  <span className="text-sm text-slate-400">Aucun montant chiffré sur la période</span>
                ) : (
                  procurementSnapshot.currencies.slice(0, 4).map((entry, idx) => (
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
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                <span>{procurementSnapshot.pricedCount} dossier(s) chiffré(s)</span>
                <span>·</span>
                <span>Local : {procurementSnapshot.localCount}</span>
                <span>·</span>
                <span>COMEX : {procurementSnapshot.comexCount}</span>
              </div>
            </div>
          </SmartDrawer>

          {/* 3. Heavy Analytics Drawer #1 — SLA Performance Dashboard (mutually exclusive with #2) */}
          <SmartDrawer
            id="perf-sla-charts"
            title="Analytique Performance & Cycles SLA"
            icon={<Activity className="h-3.5 w-3.5" />}
            heavy
            hasChange={procurementSnapshot.localCount + procurementSnapshot.comexCount > 0}
            lastStep={`Local : ${procurementSnapshot.localCount} · COMEX : ${procurementSnapshot.comexCount}`}
            totalItems={procurementSnapshot.localCount + procurementSnapshot.comexCount}
            seenKey="perf:sla-charts"
            changeFingerprint={`${procurementSnapshot.localCount}:${procurementSnapshot.comexCount}:${procurementSnapshot.pausedCount}`}
            bodyClassName="p-5"
          >
            <PerformanceDashboard />
          </SmartDrawer>

          {/* 4. Heavy Analytics Drawer #2 — Inter-Site Benchmarking & Insights (Manager only) */}
          {isManager && (
            <SmartDrawer
              id="perf-insights"
              title="Benchmarking Inter-Sites & Insights"
              icon={<TrendingUp className="h-3.5 w-3.5" />}
              heavy
              hasChange={procurementSnapshot.localCount + procurementSnapshot.comexCount > 0}
              lastStep="Comparatif sites, vélocité et goulots d’étranglement"
              seenKey="perf:insights"
              changeFingerprint={`${procurementSnapshot.localCount}:${procurementSnapshot.comexCount}`}
              bodyClassName="p-5"
            >
              <PerformanceInsights />
            </SmartDrawer>
          )}
        </div>
      </SmartDrawerGroup>
    </Modal>
  );
}
