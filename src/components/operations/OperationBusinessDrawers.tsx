import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  CheckCircle2,
  Database,
  FileCheck2,
  PackageCheck,
  Plus,
  Scale,
  ShieldAlert,
  TrendingDown,
  UserCheck
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import {
  computeComexLandedCost,
  computeObjectiveSavings,
  convertAmountToDZD,
  evaluateComexBundleCompleteness,
  evaluateComexDemurrage,
  evaluateThreeQuotesCompliance,
  evaluateThreeWayMatchVariance,
  resolveActiveDelegateClient,
  resolveMatchingDoaTiers
} from '../../lib/businessLogic';
import { resolveObjectiveScope } from '../../lib/slaUtils';
import { generateDefaultWorkflowBlocks } from '../../store/slices/createTaskSlice';
import { SmartDrawer } from '../ui/SmartDrawer';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import type {
  ComexDossierData,
  Objective,
  PartialReception,
  RetentionGuaranteeData,
  ThreeWayMatchData
} from '../../types';

interface OperationBusinessDrawersProps {
  objective: Objective;
  canEdit: boolean;
  isTerminalLocked: boolean;
  onNavigateToMatrix: () => void;
}

export function OperationBusinessDrawers({
  objective,
  canEdit,
  isTerminalLocked,
  onNavigateToMatrix
}: OperationBusinessDrawersProps) {
  const {
    businessRulesConfig,
    comexConfig,
    budgetMatchConfig,
    erpStatus,
    comparisonMatrices,
    delegations,
    users,
    workflowTemplates,
    globalRules,
    taskConfigurations,
    currentUser,
    updateObjective,
    addObjective,
    pushObjectiveToErp,
    showToast
  } = useStore();

  const scope = useMemo(
    () => resolveObjectiveScope(objective, workflowTemplates),
    [objective, workflowTemplates]
  );
  const amountDZD = convertAmountToDZD(objective.quoteAmount, objective.currency, comexConfig);
  const doaTiers = useMemo(
    () => resolveMatchingDoaTiers(amountDZD, scope, businessRulesConfig),
    [amountDZD, scope, businessRulesConfig]
  );
  const quotesCheck = useMemo(
    () => evaluateThreeQuotesCompliance(objective, comparisonMatrices, businessRulesConfig, comexConfig),
    [objective, comparisonMatrices, businessRulesConfig, comexConfig]
  );
  const savings = useMemo(() => computeObjectiveSavings(objective, comexConfig), [objective, comexConfig]);
  const activeDelegate = useMemo(
    () => resolveActiveDelegateClient(objective.managerId, scope, delegations, businessRulesConfig),
    [objective.managerId, scope, delegations, businessRulesConfig]
  );
  const delegateUser = activeDelegate ? users.find((u) => u.id === activeDelegate.delegateId) : null;

  // Waiver inline state
  const [waiverReason, setWaiverReason] = useState(
    objective.waiver?.reason || businessRulesConfig.waiverReasons[0] || ''
  );
  const [waiverJustif, setWaiverJustif] = useState(objective.waiver?.justification || '');

  // COMEX draft state
  const [comexDraft, setComexDraft] = useState<ComexDossierData>(() => ({
    ...(objective.comexData || {}),
    freePortDays: objective.comexData?.freePortDays ?? comexConfig.defaultFreePortDays,
    dailyDemurrageDZD: objective.comexData?.dailyDemurrageDZD ?? comexConfig.defaultDailyDemurrageDZD,
    landedCost: {
      currency: (objective.currency as 'EUR' | 'USD' | 'DZD') || 'EUR',
      fobAmount: objective.comexData?.landedCost?.fobAmount ?? objective.quoteAmount ?? 0,
      fxRate:
        objective.comexData?.landedCost?.fxRate ??
        (objective.currency === 'USD'
          ? comexConfig.fxRatesToDZD.USD
          : objective.currency === 'EUR'
            ? comexConfig.fxRatesToDZD.EUR
            : 1),
      freightAmount: objective.comexData?.landedCost?.freightAmount ?? 0,
      insuranceAmount: objective.comexData?.landedCost?.insuranceAmount,
      customsDutyPct: objective.comexData?.landedCost?.customsDutyPct ?? comexConfig.defaultCustomsDutyPct,
      transitFeesDZD: objective.comexData?.landedCost?.transitFeesDZD ?? comexConfig.defaultTransitFeeDZD,
      otherCostsDZD: objective.comexData?.landedCost?.otherCostsDZD ?? 0,
      unitQuantity: objective.comexData?.landedCost?.unitQuantity ?? 1
    }
  }));

  // Partial Reception quick form
  const [newBl, setNewBl] = useState('');
  const [newBr, setNewBr] = useState('');
  const [newOrderedQty, setNewOrderedQty] = useState('1');
  const [newReceivedQty, setNewReceivedQty] = useState('1');
  const [newRecStatus, setNewRecStatus] = useState<'Conforme' | 'Réserves' | 'Refusé'>('Conforme');
  const [newRecNotes, setNewRecNotes] = useState('');

  // 3-Way Match draft
  const [matchDraft, setMatchDraft] = useState<ThreeWayMatchData>(() => ({
    poNumber: objective.threeWayMatch?.poNumber || objective.erpSync?.externalPoNumber || objective.internalReference || '',
    poAmount: objective.threeWayMatch?.poAmount ?? objective.quoteAmount ?? 0,
    brNumber: objective.threeWayMatch?.brNumber || '',
    brQty: objective.threeWayMatch?.brQty ?? 1,
    invoiceNumber: objective.threeWayMatch?.invoiceNumber || '',
    invoiceAmount: objective.threeWayMatch?.invoiceAmount ?? 0,
    invoiceDate: objective.threeWayMatch?.invoiceDate || '',
    status: objective.threeWayMatch?.status || 'En attente',
    notes: objective.threeWayMatch?.notes || ''
  }));

  // Retention Guarantee draft
  const [retDraft, setRetDraft] = useState<RetentionGuaranteeData>(() => ({
    enabled: objective.retentionGuarantee?.enabled ?? false,
    pct: objective.retentionGuarantee?.pct ?? budgetMatchConfig.retentionGuaranteeDefaultPct,
    retainedAmountDZD:
      objective.retentionGuarantee?.retainedAmountDZD ??
      Math.round(amountDZD * ((budgetMatchConfig.retentionGuaranteeDefaultPct || 5) / 100)),
    provisionalPvDate: objective.retentionGuarantee?.provisionalPvDate || '',
    releaseDueDate: objective.retentionGuarantee?.releaseDueDate || '',
    status: objective.retentionGuarantee?.status || 'Active'
  }));

  const [isPushingErp, setIsPushingErp] = useState(false);

  const demurrage = useMemo(
    () => evaluateComexDemurrage(comexDraft, comexConfig),
    [comexDraft, comexConfig]
  );
  const landedCost = useMemo(
    () => computeComexLandedCost(comexDraft, comexConfig),
    [comexDraft, comexConfig]
  );
  const bundleStatus = useMemo(
    () => evaluateComexBundleCompleteness({ ...objective, comexData: comexDraft }, comexConfig),
    [objective, comexDraft, comexConfig]
  );
  const matchEval = useMemo(
    () => evaluateThreeWayMatchVariance(matchDraft, budgetMatchConfig, objective.paymentBlocked),
    [matchDraft, budgetMatchConfig, objective.paymentBlocked]
  );

  const saveWaiver = async (enabled: boolean) => {
    const ok = await updateObjective({
      ...objective,
      waiver: enabled
        ? {
            enabled: true,
            reason: waiverReason || businessRulesConfig.waiverReasons[0] || 'Dérogation validée',
            justification: waiverJustif.trim() || undefined,
            approvedBy: currentUser?.name,
            approvedAt: new Date().toISOString()
          }
        : undefined
    });
    if (ok) {
      showToast({
        message: enabled ? 'Dérogation 3 devis enregistrée' : 'Dérogation retirée',
        type: 'success'
      });
    }
  };

  const saveComex = async () => {
    const ok = await updateObjective({
      ...objective,
      comexData: comexDraft
    });
    if (ok) showToast({ message: 'Dossier COMEX mis à jour', type: 'success' });
  };

  const setDocStatus = (docCode: string, status: 'Manquant' | 'Reçu' | 'Validé') => {
    const existing = comexDraft.docChecklist || [];
    const found = existing.some((d) => d.docCode === docCode);
    const nextList = found
      ? existing.map((d) =>
          d.docCode === docCode ? { ...d, status, receivedAt: status !== 'Manquant' ? new Date().toISOString() : undefined } : d
        )
      : [...existing, { docCode, status, receivedAt: status !== 'Manquant' ? new Date().toISOString() : undefined }];
    setComexDraft({ ...comexDraft, docChecklist: nextList });
  };

  const addPartialReception = async () => {
    if (!newBl.trim()) return;
    const item: PartialReception = {
      id: `rec_${Date.now()}`,
      blNumber: newBl.trim(),
      brNumber: newBr.trim() || undefined,
      date: new Date().toISOString().slice(0, 10),
      orderedQty: Number(newOrderedQty) || 0,
      receivedQty: Number(newReceivedQty) || 0,
      status: newRecStatus,
      notes: newRecNotes.trim() || undefined,
      recordedBy: currentUser?.name || 'Opérateur'
    };
    const nextReceptions = [...(objective.receptions || []), item];
    const ok = await updateObjective({ ...objective, receptions: nextReceptions });
    if (ok) {
      setNewBl('');
      setNewBr('');
      setNewRecNotes('');
      showToast({ message: `Réception ${item.blNumber} enregistrée`, type: 'success' });
    }
  };

  const saveThreeWayAndRetention = async () => {
    const computedStatus = matchEval.computedStatus;
    const ok = await updateObjective({
      ...objective,
      threeWayMatch: {
        ...matchDraft,
        status: computedStatus,
        verifiedBy: currentUser?.name,
        verifiedAt: new Date().toISOString()
      },
      retentionGuarantee: retDraft
    });
    if (ok) showToast({ message: '3-Way Match & Retenue de garantie enregistrés', type: 'success' });
  };

  const triggerLinkedLitigation = async () => {
    const litTpl = workflowTemplates.find((t) => t.code === 'TRV-LIT-12');
    const nowIso = new Date().toISOString();
    const blocks = generateDefaultWorkflowBlocks(
      {
        type: 'Audit Sécurité',
        priority: 'Urgent',
        workflowTemplateId: litTpl?.id,
        startDate: nowIso
      },
      globalRules,
      taskConfigurations,
      workflowTemplates
    );
    const litId = `obj_lit_${Date.now()}`;
    const litObj: Objective = {
      id: litId,
      title: `Litige / NC — ${objective.title.slice(0, 120)}`,
      description: `Non-conformité déclenchée depuis le dossier ${objective.internalReference || objective.id} (Fournisseur : ${objective.supplierName || 'N/A'}).`,
      siteId: objective.siteId,
      department: objective.department,
      assigneeId: objective.assigneeId,
      managerId: objective.managerId,
      priority: 'Urgent',
      status: 'Nouveau',
      type: 'Audit Sécurité',
      healthStatus: 'Attention',
      riskScore: 60,
      riskLevel: 'Élevé',
      complexityScore: 'Moyen',
      totalSlaHours: litTpl?.estimatedTotalSlaHours || 144,
      startDate: nowIso,
      dueDate: new Date(Date.now() + 6 * 86_400_000).toISOString(),
      createdAt: nowIso,
      workflowTemplateId: litTpl?.id,
      blocks,
      workflow: blocks.flatMap((b) => b.tasks),
      supplierId: objective.supplierId,
      supplierName: objective.supplierName,
      quoteAmount: objective.quoteAmount,
      currency: objective.currency,
      parentObjectiveId: objective.id,
      customFields: { dossierOrigine: objective.internalReference || objective.id },
      comments: [],
      auditLog: [],
      attachments: [],
      dependencies: [objective.id]
    };

    const created = await addObjective(litObj);
    if (!created) return;

    const shouldBlockPayment = budgetMatchConfig.autoBlockPaymentOnLitigation;
    await updateObjective({
      ...objective,
      paymentBlocked: shouldBlockPayment ? true : objective.paymentBlocked,
      dependencies: Array.from(new Set([...(objective.dependencies || []), litId])),
      threeWayMatch: {
        ...(objective.threeWayMatch || matchDraft),
        status: shouldBlockPayment ? 'Bloqué litige' : (objective.threeWayMatch?.status || 'En attente')
      }
    });
    showToast({
      message: shouldBlockPayment
        ? 'Ticket Litige TRV-LIT-12 créé et règlement bloqué automatiquement'
        : 'Ticket Litige TRV-LIT-12 créé et rattaché au dossier',
      type: 'warning'
    });
  };

  const handlePushErp = async () => {
    setIsPushingErp(true);
    const res = await pushObjectiveToErp(objective.id);
    setIsPushingErp(false);
    showToast({
      message: res.message || (res.ok ? 'Dossier synchronisé ERP' : 'Erreur synchronisation ERP'),
      type: res.ok ? 'success' : 'error'
    });
  };

  const govHasAlert = !quotesCheck.compliant || Boolean(objective.paymentBlocked);
  const comexHasAlert =
    scope === 'COMEX' &&
    comexConfig.comexModuleEnabled &&
    (demurrage.level === 'critical' || (comexConfig.enforceDocumentBundleOnClose && !bundleStatus.isComplete));
  const matchHasAlert = matchEval.hasPriceAlert || Boolean(objective.paymentBlocked);

  return (
    <div className="space-y-3">
      {/* 1. Gouvernance DoA, 3 Devis, Savings, Intérim & ERP */}
      <SmartDrawer
        id="business-governance"
        title="Gouvernance DoA, 3 Devis & ERP"
        icon={<Scale className="h-3.5 w-3.5" />}
        hasAlert={govHasAlert}
        alertLabel={objective.paymentBlocked ? 'Paiement bloqué' : '3 devis requis'}
        hasChange={doaTiers.length > 0 || savings.hasData || Boolean(activeDelegate)}
        lastStep={
          objective.paymentBlocked
            ? 'Règlement bloqué (litige actif)'
            : quotesCheck.applicable
              ? quotesCheck.message
              : doaTiers.length > 0
                ? `${doaTiers.length} palier(s) DoA`
                : 'Conforme'
        }
        seenKey={`op:${objective.id}:gov`}
        changeFingerprint={`${quotesCheck.compliant}:${savings.savingsDZD}:${objective.paymentBlocked}:${objective.erpSync?.externalPoNumber || ''}`}
      >
        <div className="space-y-3 text-xs">
          {activeDelegate && delegateUser && (
            <div className="flex items-center gap-2 rounded-xl border border-violet-500/25 bg-violet-500/10 p-2.5 text-violet-700">
              <UserCheck className="h-4 w-4 shrink-0" />
              <span>
                <strong>Intérim actif :</strong> {delegateUser.name} assure les validations jusqu’au{' '}
                {activeDelegate.endDate} ({activeDelegate.reason}).
              </span>
            </div>
          )}

          {/* DoA & Savings summary */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Matrice DoA ({scope})</p>
              {doaTiers.length === 0 ? (
                <p className="mt-1 text-slate-300">Aucun palier supplémentaire requis</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {doaTiers.map((t) => (
                    <li key={t.id} className="font-medium text-[var(--foreground)]">
                      {t.label} → <span className="text-emerald-700">{t.requiredRole}</span> ({t.slaHours}h)
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {businessRulesConfig.trackSavingsEnabled && (
              <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Économies négociées (Savings)</p>
                {savings.hasData ? (
                  <p
                    className={`mt-1 flex items-center gap-1.5 text-sm font-bold tabular-nums ${
                      savings.savingsDZD >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    <TrendingDown className="h-4 w-4" />
                    {savings.savingsDZD >= 0 ? '+' : ''}
                    {savings.savingsDZD.toLocaleString('fr-FR')} DZD ({savings.savingsPct}%)
                  </p>
                ) : (
                  <p className="mt-1 text-slate-400">Renseignez un budget initial estimé pour calculer le gain.</p>
                )}
              </div>
            )}
          </div>

          {/* 3 Quotes Compliance & Waiver */}
          {quotesCheck.applicable && (
            <div className="space-y-2 rounded-xl border border-[var(--surface-hairline)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant={quotesCheck.compliant ? 'success' : 'destructive'}>
                    {quotesCheck.compliant ? 'Conforme' : 'Action requise'}
                  </Badge>
                  <span className="font-medium text-[var(--foreground)]">{quotesCheck.message}</span>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={onNavigateToMatrix}>
                  Ouvrir Matrice Comparative
                </Button>
              </div>

              {businessRulesConfig.allowWaiver && canEdit && !isTerminalLocked && (
                <div className="mt-2 space-y-2 border-t border-[var(--surface-hairline)] pt-2">
                  <p className="text-[11px] font-semibold text-slate-400">Dérogation de mise en concurrence</p>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={waiverReason}
                      onChange={(e) => setWaiverReason(e.target.value)}
                      className="liquid-input h-8 flex-1 rounded-lg px-2 text-xs"
                    >
                      {businessRulesConfig.waiverReasons.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={waiverJustif}
                      onChange={(e) => setWaiverJustif(e.target.value)}
                      placeholder="Justification / réf. accord DG…"
                      className="liquid-input h-8 flex-1 rounded-lg px-2.5 text-xs"
                    />
                    {objective.waiver?.enabled ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => saveWaiver(false)}>
                        Retirer
                      </Button>
                    ) : (
                      <Button type="button" size="sm" onClick={() => saveWaiver(true)}>
                        Valider dérogation
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ERP Sync Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] p-2.5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-600" />
              <div>
                <p className="font-semibold text-[var(--foreground)]">
                  Passerelle ERP ({erpStatus.provider.toUpperCase()})
                </p>
                <p className="text-[11px] text-slate-400">
                  {objective.erpSync?.externalPoNumber
                    ? `Réf. ERP : ${objective.erpSync.externalPoNumber}`
                    : 'Non synchronisé avec Odoo / ERP'}
                </p>
              </div>
            </div>
            {canEdit && (
              <Button type="button" variant="outline" size="sm" onClick={handlePushErp} disabled={isPushingErp}>
                {isPushingErp ? 'Synchro…' : 'Synchroniser ERP'}
              </Button>
            )}
          </div>
        </div>
      </SmartDrawer>

      {/* 2. Dossier COMEX Structuré (conditionnel sur périmètre COMEX) */}
      {scope === 'COMEX' && comexConfig.comexModuleEnabled && (
        <SmartDrawer
          id="comex-dossier"
          title="Dossier COMEX · Liasse, Surestaries & Coût de Revient"
          icon={<Anchor className="h-3.5 w-3.5" />}
          heavy
          hasAlert={comexHasAlert}
          alertLabel={demurrage.level === 'critical' ? `Surestaries +${demurrage.overdueDays}j` : 'Liasse incomplète'}
          hasChange={Boolean(objective.comexData?.domiciliationNumber || objective.comexData?.d10Number)}
          lastStep={`Liasse ${bundleStatus.receivedCount}/${bundleStatus.totalRequired} · Rendu usine ${landedCost.totalLandedCostDZD.toLocaleString('fr-FR')} DZD`}
          seenKey={`op:${objective.id}:comex`}
          changeFingerprint={`${bundleStatus.receivedCount}:${demurrage.overdueDays}:${comexDraft.bankClearanceStatus || ''}`}
        >
          <div className="space-y-4 text-xs">
            {/* Demurrage alert strip */}
            {demurrage.active && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 ${
                  demurrage.level === 'critical'
                    ? 'border border-red-500/30 bg-red-500/10 text-red-700'
                    : demurrage.level === 'warning'
                      ? 'border border-amber-500/30 bg-amber-500/10 text-amber-800'
                      : 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-700'
                }`}
              >
                <span className="font-semibold">
                  {demurrage.overdueDays > 0
                    ? `SURESTARIES EN COURS : +${demurrage.overdueDays} jour(s) hors franchise (${demurrage.estimatedDemurrageDZD.toLocaleString('fr-FR')} DZD estimés)`
                    : `Franchise portuaire : ${demurrage.remainingFreeDays} jour(s) restant(s) sur ${demurrage.freeDays}j`}
                </span>
                <span className="font-mono text-[11px]">{demurrage.daysAtPort}j au port</span>
              </div>
            )}

            {/* Structured COMEX fields */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Incoterm</label>
                <select
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.incoterm || 'FOB'}
                  onChange={(e) =>
                    setComexDraft({ ...comexDraft, incoterm: e.target.value as ComexDossierData['incoterm'] })
                  }
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                >
                  {(['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'CIP', 'DAP', 'DDP'] as const).map((inc) => (
                    <option key={inc} value={inc}>
                      {inc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Mode paiement</label>
                <select
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.paymentMode || 'LC'}
                  onChange={(e) =>
                    setComexDraft({ ...comexDraft, paymentMode: e.target.value as ComexDossierData['paymentMode'] })
                  }
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                >
                  {(['LC', 'RemDoc', 'Transfert libre', 'Virement Export'] as const).map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Code HS Douanier</label>
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.hsCode || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, hsCode: e.target.value })}
                  placeholder="Ex. 3824.40.00"
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Banque domiciliataire</label>
                <select
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.bankName || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, bankName: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                >
                  <option value="">Sélectionner…</option>
                  {comexConfig.banks.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">N° Domiciliation</label>
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.domiciliationNumber || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, domiciliationNumber: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">N° B/L ou LTA</label>
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.blOrAwbNumber || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, blOrAwbNumber: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Port / Aéroport</label>
                <select
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.portName || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, portName: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                >
                  <option value="">Sélectionner…</option>
                  {comexConfig.ports.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">ETA Navire / Vol</label>
                <input
                  type="date"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.etaDate || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, etaDate: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Arrivée Port (début franchise)</label>
                <input
                  type="date"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.portArrivalDate || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, portArrivalDate: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">N° Déclaration D10</label>
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.d10Number || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, d10Number: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Apurement Bancaire</label>
                <select
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.bankClearanceStatus || 'Non démarré'}
                  onChange={(e) =>
                    setComexDraft({
                      ...comexDraft,
                      bankClearanceStatus: e.target.value as ComexDossierData['bankClearanceStatus']
                    })
                  }
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                >
                  <option value="Non démarré">Non démarré</option>
                  <option value="D10 déposé">D10 déposé en banque</option>
                  <option value="Apuré">Apuré / Soldé</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-400">Échéance Réexport / Caution</label>
                <input
                  type="date"
                  disabled={!canEdit || isTerminalLocked}
                  value={comexDraft.reExportDeadline || ''}
                  onChange={(e) => setComexDraft({ ...comexDraft, reExportDeadline: e.target.value })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-xs"
                />
              </div>
            </div>

            {/* Liasse Documentaire Checklist */}
            <div className="space-y-1.5 rounded-xl bg-[var(--surface-subtle)] p-3">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                  <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                  Liasse documentaire ({bundleStatus.receivedCount}/{bundleStatus.totalRequired})
                </p>
                <Badge variant={bundleStatus.isComplete ? 'success' : 'warning'}>
                  {bundleStatus.isComplete ? 'Complète' : 'Incomplète'}
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {bundleStatus.requiredDocs.map((doc) => (
                  <div
                    key={doc.code}
                    className="flex items-center justify-between rounded-lg bg-[var(--surface-glass)] px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-[var(--foreground)]">
                      <span className="mr-1 font-mono text-[10px] text-slate-400">{doc.code}</span>
                      {doc.label}
                    </span>
                    <select
                      disabled={!canEdit || isTerminalLocked}
                      value={doc.status}
                      onChange={(e) => setDocStatus(doc.code, e.target.value as 'Manquant' | 'Reçu' | 'Validé')}
                      className="liquid-input h-7 rounded-md px-1.5 text-[11px]"
                    >
                      <option value="Manquant">Manquant</option>
                      <option value="Reçu">Reçu</option>
                      <option value="Validé">Validé</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* Landed Cost Calculator */}
            {comexConfig.landedCostEnabled && (
              <div className="space-y-2 rounded-xl border border-[var(--surface-hairline)] p-3">
                <p className="font-semibold text-[var(--foreground)]">Calculateur Coût de Revient (Landed Cost)</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="text-[10px] text-slate-400">FOB (devise)</label>
                    <input
                      type="number"
                      disabled={!canEdit || isTerminalLocked}
                      value={comexDraft.landedCost?.fobAmount ?? 0}
                      onChange={(e) =>
                        setComexDraft({
                          ...comexDraft,
                          landedCost: { ...comexDraft.landedCost, fobAmount: Number(e.target.value) || 0 }
                        })
                      }
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2 text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Fret (devise)</label>
                    <input
                      type="number"
                      disabled={!canEdit || isTerminalLocked}
                      value={comexDraft.landedCost?.freightAmount ?? 0}
                      onChange={(e) =>
                        setComexDraft({
                          ...comexDraft,
                          landedCost: { ...comexDraft.landedCost, freightAmount: Number(e.target.value) || 0 }
                        })
                      }
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2 text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Taux change</label>
                    <input
                      type="number"
                      step="0.01"
                      disabled={!canEdit || isTerminalLocked}
                      value={comexDraft.landedCost?.fxRate ?? 145}
                      onChange={(e) =>
                        setComexDraft({
                          ...comexDraft,
                          landedCost: { ...comexDraft.landedCost, fxRate: Number(e.target.value) || 1 }
                        })
                      }
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2 text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Droits douane (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      disabled={!canEdit || isTerminalLocked}
                      value={comexDraft.landedCost?.customsDutyPct ?? 15}
                      onChange={(e) =>
                        setComexDraft({
                          ...comexDraft,
                          landedCost: { ...comexDraft.landedCost, customsDutyPct: Number(e.target.value) || 0 }
                        })
                      }
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2 text-right tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-700 tabular-nums">
                  <span>CIF : {landedCost.cifDZD.toLocaleString('fr-FR')} DZD</span>
                  <span>Douane : {landedCost.customsDutyDZD.toLocaleString('fr-FR')} DZD</span>
                  <strong>Coût de revient : {landedCost.totalLandedCostDZD.toLocaleString('fr-FR')} DZD</strong>
                </div>
              </div>
            )}

            {canEdit && !isTerminalLocked && (
              <div className="flex justify-end">
                <Button type="button" size="sm" onClick={saveComex}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Enregistrer le dossier COMEX
                </Button>
              </div>
            )}
          </div>
        </SmartDrawer>
      )}

      {/* 3. Réceptions partielles, 3-Way Match, Retenue de Garantie & Litige 1-clic */}
      {budgetMatchConfig.threeWayMatchEnabled && (
        <SmartDrawer
          id="reception-three-way"
          title="Réceptions, 3-Way Match & Retenue de Garantie"
          icon={<PackageCheck className="h-3.5 w-3.5" />}
          heavy
          hasAlert={matchHasAlert}
          alertLabel={objective.paymentBlocked ? 'Bloqué litige' : `Écart ${matchEval.priceVariancePct}%`}
          hasChange={(objective.receptions?.length || 0) > 0 || Boolean(objective.threeWayMatch?.invoiceNumber)}
          lastStep={`${objective.receptions?.length || 0} réception(s) · 3-Way : ${matchEval.computedStatus}`}
          totalItems={objective.receptions?.length || 0}
          seenKey={`op:${objective.id}:3way`}
          changeFingerprint={`${objective.receptions?.length || 0}:${matchEval.computedStatus}:${objective.retentionGuarantee?.status || ''}`}
        >
          <div className="space-y-4 text-xs">
            {/* Réceptions partielles */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[var(--foreground)]">
                  Livraisons & Réceptions partielles ({objective.receptions?.length || 0})
                </p>
                {canEdit && !isTerminalLocked && (
                  <Button type="button" variant="destructive" size="sm" onClick={triggerLinkedLitigation}>
                    <ShieldAlert className="h-3.5 w-3.5" /> Déclarer Litige / NC (TRV-LIT-12)
                  </Button>
                )}
              </div>

              {(objective.receptions || []).map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2"
                >
                  <div>
                    <span className="font-mono font-bold text-[var(--foreground)]">{rec.blNumber}</span>
                    {rec.brNumber && <span className="ml-2 text-slate-400">BR {rec.brNumber}</span>}
                    <span className="ml-2 text-slate-400">
                      Reçu {rec.receivedQty}/{rec.orderedQty} · {rec.date}
                    </span>
                    {rec.notes && <p className="text-[11px] text-slate-400">{rec.notes}</p>}
                  </div>
                  <Badge
                    variant={
                      rec.status === 'Conforme' ? 'success' : rec.status === 'Réserves' ? 'warning' : 'destructive'
                    }
                  >
                    {rec.status}
                  </Badge>
                </div>
              ))}

              {canEdit && !isTerminalLocked && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-[var(--surface-hairline-strong)] p-2.5 sm:grid-cols-6">
                  <input
                    type="text"
                    placeholder="N° BL *"
                    value={newBl}
                    onChange={(e) => setNewBl(e.target.value)}
                    className="liquid-input h-8 rounded-lg px-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="N° BR"
                    value={newBr}
                    onChange={(e) => setNewBr(e.target.value)}
                    className="liquid-input h-8 rounded-lg px-2 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Qté cmd"
                    value={newOrderedQty}
                    onChange={(e) => setNewOrderedQty(e.target.value)}
                    className="liquid-input h-8 rounded-lg px-2 text-right text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Qté reçue"
                    value={newReceivedQty}
                    onChange={(e) => setNewReceivedQty(e.target.value)}
                    className="liquid-input h-8 rounded-lg px-2 text-right text-xs"
                  />
                  <select
                    value={newRecStatus}
                    onChange={(e) => setNewRecStatus(e.target.value as 'Conforme' | 'Réserves' | 'Refusé')}
                    className="liquid-input h-8 rounded-lg px-2 text-xs"
                  >
                    <option value="Conforme">Conforme</option>
                    <option value="Réserves">Avec réserves</option>
                    <option value="Refusé">Refusé</option>
                  </select>
                  <Button type="button" size="sm" onClick={addPartialReception}>
                    <Plus className="h-3.5 w-3.5" /> Ajouter BL
                  </Button>
                </div>
              )}
            </div>

            {/* 3-Way Match */}
            <div className="space-y-2 rounded-xl bg-[var(--surface-subtle)] p-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[var(--foreground)]">Rapprochement 3 Voies (BC / BR / Facture)</p>
                <Badge
                  variant={
                    matchEval.computedStatus === 'Conforme'
                      ? 'success'
                      : matchEval.computedStatus === 'En attente'
                        ? 'secondary'
                        : 'destructive'
                  }
                >
                  {matchEval.computedStatus}
                  {matchEval.priceVariancePct > 0 ? ` (${matchEval.priceVariancePct}%)` : ''}
                </Badge>
              </div>
              {matchEval.hasPriceAlert && !objective.paymentBlocked && (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-red-600">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Écart prix ({matchEval.priceVariancePct}%) supérieur à la tolérance configurée (
                  {budgetMatchConfig.maxPriceVariancePct}%).
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  placeholder="N° Bon de Commande"
                  value={matchDraft.poNumber || ''}
                  onChange={(e) => setMatchDraft({ ...matchDraft, poNumber: e.target.value })}
                  className="liquid-input h-8 rounded-lg px-2 font-mono text-xs"
                />
                <input
                  type="number"
                  disabled={!canEdit || isTerminalLocked}
                  placeholder="Montant BC"
                  value={matchDraft.poAmount ?? 0}
                  onChange={(e) => setMatchDraft({ ...matchDraft, poAmount: Number(e.target.value) || 0 })}
                  className="liquid-input h-8 rounded-lg px-2 text-right text-xs tabular-nums"
                />
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  placeholder="N° BR"
                  value={matchDraft.brNumber || ''}
                  onChange={(e) => setMatchDraft({ ...matchDraft, brNumber: e.target.value })}
                  className="liquid-input h-8 rounded-lg px-2 font-mono text-xs"
                />
                <input
                  type="text"
                  disabled={!canEdit || isTerminalLocked}
                  placeholder="N° Facture"
                  value={matchDraft.invoiceNumber || ''}
                  onChange={(e) => setMatchDraft({ ...matchDraft, invoiceNumber: e.target.value })}
                  className="liquid-input h-8 rounded-lg px-2 font-mono text-xs"
                />
                <input
                  type="number"
                  disabled={!canEdit || isTerminalLocked}
                  placeholder="Montant Facture"
                  value={matchDraft.invoiceAmount ?? 0}
                  onChange={(e) => setMatchDraft({ ...matchDraft, invoiceAmount: Number(e.target.value) || 0 })}
                  className="liquid-input h-8 rounded-lg px-2 text-right text-xs tabular-nums"
                />
                <input
                  type="date"
                  disabled={!canEdit || isTerminalLocked}
                  value={matchDraft.invoiceDate || ''}
                  onChange={(e) => setMatchDraft({ ...matchDraft, invoiceDate: e.target.value })}
                  className="liquid-input h-8 rounded-lg px-2 text-xs"
                />
              </div>
            </div>

            {/* Retenue de Garantie */}
            <div className="space-y-2 rounded-xl border border-[var(--surface-hairline)] p-3">
              <label className="flex cursor-pointer items-center justify-between font-semibold text-[var(--foreground)]">
                <span>Retenue de garantie Travaux / CAPEX</span>
                <input
                  type="checkbox"
                  disabled={!canEdit || isTerminalLocked}
                  checked={retDraft.enabled}
                  onChange={(e) => setRetDraft({ ...retDraft, enabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              {retDraft.enabled && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="text-[10px] text-slate-400">Taux (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      disabled={!canEdit || isTerminalLocked}
                      value={retDraft.pct}
                      onChange={(e) => {
                        const pct = Number(e.target.value) || 0;
                        setRetDraft({ ...retDraft, pct, retainedAmountDZD: Math.round(amountDZD * (pct / 100)) });
                      }}
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2 text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Montant retenu (DZD)</label>
                    <input
                      type="number"
                      disabled={!canEdit || isTerminalLocked}
                      value={retDraft.retainedAmountDZD}
                      onChange={(e) => setRetDraft({ ...retDraft, retainedAmountDZD: Number(e.target.value) || 0 })}
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2 text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Date levée prévue</label>
                    <input
                      type="date"
                      disabled={!canEdit || isTerminalLocked}
                      value={retDraft.releaseDueDate || ''}
                      onChange={(e) => setRetDraft({ ...retDraft, releaseDueDate: e.target.value })}
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Statut</label>
                    <select
                      disabled={!canEdit || isTerminalLocked}
                      value={retDraft.status}
                      onChange={(e) =>
                        setRetDraft({ ...retDraft, status: e.target.value as RetentionGuaranteeData['status'] })
                      }
                      className="liquid-input mt-0.5 h-8 w-full rounded-lg px-2"
                    >
                      <option value="Active">Active</option>
                      <option value="À libérer">À libérer</option>
                      <option value="Libérée">Libérée</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {canEdit && !isTerminalLocked && (
              <div className="flex justify-end">
                <Button type="button" size="sm" onClick={saveThreeWayAndRetention}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Enregistrer 3-Way Match & Retenue
                </Button>
              </div>
            )}
          </div>
        </SmartDrawer>
      )}
    </div>
  );
}
