import React, { useMemo } from 'react';
import {
  Anchor,
  BarChart3,
  Building2,
  Clock,
  Flame,
  TrendingDown,
  Users,
  Wallet
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import {
  computeBudgetConsumption,
  computeObjectiveSavings,
  computeSupplierMetrics,
  convertAmountToDZD,
  evaluateComexDemurrage
} from '../../lib/businessLogic';
import { resolveObjectiveScope } from '../../lib/slaUtils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import type { Objective } from '../../types';

interface ProcurementComexAnalyticsProps {
  objectives: Objective[];
  privacyMaskClass?: string;
}

export function ProcurementComexAnalytics({
  objectives,
  privacyMaskClass = ''
}: ProcurementComexAnalyticsProps) {
  const {
    sites,
    users,
    suppliers,
    budgets,
    workflowTemplates,
    comexConfig,
    supplierGovernanceConfig
  } = useStore();

  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s.name])), [sites]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u.name])), [users]);

  const metrics = useMemo(() => {
    const valid = (objectives || []).filter((o) => o.status !== 'Annulé');

    let totalSpendDZD = 0;
    const spendByCurrency: Record<string, number> = { DZD: 0, EUR: 0, USD: 0 };
    let totalSavingsDZD = 0;
    let savingsCount = 0;
    let fastTrackCount = 0;
    let totalDemurrageDZD = 0;
    let pendingD10Count = 0;
    let paymentBlockedCount = 0;

    const spendBySite = new Map<string, { label: string; amountDZD: number; count: number }>();
    const spendByDept = new Map<string, { label: string; amountDZD: number; count: number }>();
    const stepDurationMap = new Map<string, { totalHours: number; count: number }>();
    const buyerWorkload = new Map<string, { name: string; activeCount: number; weight: number }>();

    for (const o of valid) {
      const cur = o.currency || 'DZD';
      const rawAmt = typeof o.quoteAmount === 'number' ? o.quoteAmount : 0;
      const amtDZD = convertAmountToDZD(rawAmt, cur, comexConfig);
      totalSpendDZD += amtDZD;
      spendByCurrency[cur] = (spendByCurrency[cur] || 0) + rawAmt;

      const sav = computeObjectiveSavings(o, comexConfig);
      if (sav.hasData) {
        totalSavingsDZD += sav.savingsDZD;
        savingsCount += 1;
      }

      const tplLower = (o.workflowTemplateId || '').toLowerCase();
      if (
        o.type === 'Achat Urgent' ||
        o.priority === 'Urgent' ||
        tplLower.includes('loc_urg') ||
        tplLower.includes('cmx_air')
      ) {
        fastTrackCount += 1;
      }

      if (o.paymentBlocked) paymentBlockedCount += 1;

      const scope = resolveObjectiveScope(o, workflowTemplates);
      if (scope === 'COMEX' && o.comexData) {
        totalDemurrageDZD += evaluateComexDemurrage(o.comexData, comexConfig).estimatedDemurrageDZD;
        if (o.comexData.bankClearanceStatus !== 'Apuré') pendingD10Count += 1;
      }

      // Spend by Site
      const sLabel = siteMap.get(o.siteId) || o.siteId;
      const prevSite = spendBySite.get(o.siteId) || { label: sLabel, amountDZD: 0, count: 0 };
      prevSite.amountDZD += amtDZD;
      prevSite.count += 1;
      spendBySite.set(o.siteId, prevSite);

      // Spend by Dept
      const deptKey = o.department || 'Autre';
      const prevDept = spendByDept.get(deptKey) || { label: deptKey, amountDZD: 0, count: 0 };
      prevDept.amountDZD += amtDZD;
      prevDept.count += 1;
      spendByDept.set(deptKey, prevDept);

      // Lead time by OperationalUnitType
      for (const step of (o.blocks || []).flatMap((b) => b.tasks || [])) {
        if (step.startDate && step.completedAt) {
          const hrs = Math.max(
            0.5,
            (new Date(step.completedAt).getTime() - new Date(step.startDate).getTime()) / 3_600_000
          );
          const key = step.category || step.type;
          const prev = stepDurationMap.get(key) || { totalHours: 0, count: 0 };
          prev.totalHours += hrs;
          prev.count += 1;
          stepDurationMap.set(key, prev);
        }
      }

      // Active workload by Buyer / Assignee
      if (o.status !== 'Terminé') {
        const w = o.complexityScore === 'Critique' ? 4 : o.complexityScore === 'Complexe' ? 3 : o.complexityScore === 'Moyen' ? 2 : 1;
        const prevB = buyerWorkload.get(o.assigneeId) || {
          name: userMap.get(o.assigneeId) || o.assigneeId,
          activeCount: 0,
          weight: 0
        };
        prevB.activeCount += 1;
        prevB.weight += w;
        buyerWorkload.set(o.assigneeId, prevB);
      }
    }

    const maverickPct = valid.length > 0 ? Math.round((fastTrackCount / valid.length) * 100) : 0;

    const topSites = Array.from(spendBySite.values()).sort((a, b) => b.amountDZD - a.amountDZD);
    const topDepts = Array.from(spendByDept.values()).sort((a, b) => b.amountDZD - a.amountDZD);
    const bottlenecks = Array.from(stepDurationMap.entries())
      .map(([stage, v]) => ({ stage, avgHours: Math.round((v.totalHours / v.count) * 10) / 10, samples: v.count }))
      .sort((a, b) => b.avgHours - a.avgHours)
      .slice(0, 6);
    const buyers = Array.from(buyerWorkload.values()).sort((a, b) => b.weight - a.weight).slice(0, 8);

    const topSuppliers = (suppliers || [])
      .map((s) => ({
        supplier: s,
        stats: computeSupplierMetrics(s, objectives, supplierGovernanceConfig, comexConfig)
      }))
      .sort((a, b) => b.stats.totalSpendDZD - a.stats.totalSpendDZD)
      .slice(0, 6);

    const budgetSummary = (budgets || []).map((b) => ({
      envelope: b,
      siteName: siteMap.get(b.siteId) || b.siteId,
      stats: computeBudgetConsumption(b, objectives, comexConfig)
    }));

    return {
      totalSpendDZD,
      spendByCurrency,
      totalSavingsDZD,
      savingsCount,
      maverickPct,
      fastTrackCount,
      totalOps: valid.length,
      totalDemurrageDZD,
      pendingD10Count,
      paymentBlockedCount,
      topSites,
      topDepts,
      bottlenecks,
      buyers,
      topSuppliers,
      budgetSummary
    };
  }, [objectives, suppliers, budgets, workflowTemplates, comexConfig, supplierGovernanceConfig, siteMap, userMap]);

  const maxSiteSpend = Math.max(1, ...metrics.topSites.map((s) => s.amountDZD));
  const maxBuyerWeight = Math.max(1, ...metrics.buyers.map((b) => b.weight));

  return (
    <div className="space-y-4 pb-6">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="liquid-glass rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Spend Engagé Total</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <p className={`mt-2 text-xl font-bold text-[var(--foreground)] tabular-nums ${privacyMaskClass}`}>
            {metrics.totalSpendDZD.toLocaleString('fr-FR')} DZD
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            EUR {metrics.spendByCurrency.EUR.toLocaleString('fr-FR')} · USD{' '}
            {metrics.spendByCurrency.USD.toLocaleString('fr-FR')}
          </p>
        </div>

        <div className="liquid-glass rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Économies Négociées (Savings)</span>
            <TrendingDown className="h-4 w-4 text-emerald-600" />
          </div>
          <p
            className={`mt-2 text-xl font-bold tabular-nums ${
              metrics.totalSavingsDZD >= 0 ? 'text-emerald-700' : 'text-red-600'
            } ${privacyMaskClass}`}
          >
            {metrics.totalSavingsDZD >= 0 ? '+' : ''}
            {metrics.totalSavingsDZD.toLocaleString('fr-FR')} DZD
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Calculé sur {metrics.savingsCount} dossier(s) chiffré(s)
          </p>
        </div>

        <div className="liquid-glass rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Taux Urgence / Maverick</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-xl font-bold text-[var(--foreground)] tabular-nums">{metrics.maverickPct}%</p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {metrics.fastTrackCount} urgence(s) sur {metrics.totalOps} opérations
          </p>
        </div>

        <div className="liquid-glass rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Exposition COMEX & Litiges</span>
            <Anchor className="h-4 w-4 text-violet-600" />
          </div>
          <p className={`mt-2 text-xl font-bold text-[var(--foreground)] tabular-nums ${privacyMaskClass}`}>
            {metrics.totalDemurrageDZD.toLocaleString('fr-FR')} DZD
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {metrics.pendingD10Count} D10 non apuré(s) · {metrics.paymentBlockedCount} paiement(s) bloqué(s)
          </p>
        </div>
      </div>

      {/* Spend Analysis & Workload Balancing */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-4.5 w-4.5 text-emerald-600" />
              <div>
                <CardTitle className="text-base">Spend Analysis par Site</CardTitle>
                <CardDescription className="text-xs">
                  Volumes engagés convertis en DZD (taux configurés dans Réglages COMEX)
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.topSites.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune dépense enregistrée sur cette période.</p>
            ) : (
              metrics.topSites.map((s) => (
                <div key={s.label} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-medium text-[var(--foreground)]">
                      {s.label} <span className="text-slate-400">({s.count})</span>
                    </span>
                    <span className={`font-semibold tabular-nums ${privacyMaskClass}`}>
                      {s.amountDZD.toLocaleString('fr-FR')} DZD
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.max(4, Math.round((s.amountDZD / maxSiteSpend) * 100))}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-4.5 w-4.5 text-blue-600" />
              <div>
                <CardTitle className="text-base">Charge Active par Acheteur / Porteur</CardTitle>
                <CardDescription className="text-xs">
                  Pondérée par complexité des dossiers ouverts pour équilibrer les portefeuilles
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.buyers.length === 0 ? (
              <p className="text-xs text-slate-400">Aucun dossier actif.</p>
            ) : (
              metrics.buyers.map((b) => (
                <div key={b.name} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-medium text-[var(--foreground)]">{b.name}</span>
                    <span className="text-slate-400 tabular-nums">
                      {b.activeCount} dossier(s) · indice {b.weight}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${Math.max(6, Math.round((b.weight / maxBuyerWeight) * 100))}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottlenecks + Top Suppliers & Budgets */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4.5 w-4.5 text-amber-600" />
              <div>
                <CardTitle className="text-base">Goulots d’Étranglement par Étape Métier</CardTitle>
                <CardDescription className="text-xs">
                  Temps moyen réel constaté sur les unités clôturées
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {metrics.bottlenecks.length === 0 ? (
              <p className="text-xs text-slate-400">Pas encore suffisamment d’étapes clôturées pour calculer le lead time.</p>
            ) : (
              <div className="space-y-2">
                {metrics.bottlenecks.map((bn) => (
                  <div
                    key={bn.stage}
                    className="liquid-surface flex items-center justify-between rounded-xl px-3.5 py-2 text-xs"
                  >
                    <span className="font-medium text-[var(--foreground)]">{bn.stage}</span>
                    <span className="font-mono font-semibold text-amber-700 tabular-nums">
                      {bn.avgHours}h moy. ({bn.samples})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2.5">
              <Building2 className="h-4.5 w-4.5 text-emerald-600" />
              <div>
                <CardTitle className="text-base">Top Fournisseurs (Scoring & Spend)</CardTitle>
                <CardDescription className="text-xs">
                  Performance OTD, conformité KYC et volume cumulé
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {metrics.topSuppliers.length === 0 ? (
              <p className="text-xs text-slate-400">Aucun fournisseur référencé dans la base.</p>
            ) : (
              <div className="space-y-2">
                {metrics.topSuppliers.map(({ supplier, stats }) => (
                  <div
                    key={supplier.id}
                    className="liquid-surface flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--foreground)]">{supplier.name}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        OTD {stats.otdPct}% · {stats.totalOrders} cmd ·{' '}
                        <span className={privacyMaskClass}>{stats.totalSpendDZD.toLocaleString('fr-FR')} DZD</span>
                      </p>
                    </div>
                    <Badge variant={stats.grade === 'A' ? 'success' : stats.grade === 'D' ? 'destructive' : 'warning'}>
                      {stats.score}/100 ({stats.grade})
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
