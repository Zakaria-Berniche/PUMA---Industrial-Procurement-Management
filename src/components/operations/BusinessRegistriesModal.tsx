import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  Anchor,
  Building2,
  FileSignature,
  PackageCheck,
  Repeat,
  Settings2,
  UserCheck,
  Wallet
} from 'lucide-react';
import { formatRecurrenceSummaryFr } from '../../lib/recurrenceUtils';
import { useStore } from '../../store/useStore';
import {
  computeBudgetConsumption,
  computeContractConsumption,
  computeSupplierMetrics,
  evaluateComexDemurrage,
  evaluateThreeWayMatchVariance
} from '../../lib/businessLogic';
import { resolveObjectiveScope } from '../../lib/slaUtils';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

interface BusinessRegistriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenOperation: (taskId: string) => void;
}

export function BusinessRegistriesModal({ isOpen, onClose, onOpenOperation }: BusinessRegistriesModalProps) {
  const navigate = useNavigate();
  const {
    objectives,
    suppliers,
    budgets,
    frameworkContracts,
    delegations,
    sites,
    users,
    workflowTemplates,
    supplierGovernanceConfig,
    comexConfig,
    budgetMatchConfig,
    currentUser,
    hasPermission
  } = useStore();

  const canConfigure =
    hasPermission(currentUser, 'modules.workflow_settings') && hasPermission(currentUser, 'workflow_settings.view');

  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s.name])), [sites]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u.name])), [users]);
  const supplierMap = useMemo(() => new Map((suppliers || []).map((s) => [s.id, s.name])), [suppliers]);

  // 1. COMEX Clearances, Demurrage & Temporary Admission
  const comexItems = useMemo(() => {
    return (objectives || [])
      .filter((o) => resolveObjectiveScope(o, workflowTemplates) === 'COMEX' && o.status !== 'Annulé')
      .map((o) => ({
        obj: o,
        demurrage: evaluateComexDemurrage(o.comexData, comexConfig)
      }));
  }, [objectives, workflowTemplates, comexConfig]);

  const comexCriticalCount = comexItems.filter(
    (x) => x.demurrage.level === 'critical' || (x.obj.comexData?.d10Number && x.obj.comexData?.bankClearanceStatus !== 'Apuré')
  ).length;

  // 2. Retention Guarantees & 3-Way Match Exceptions
  const matchExceptions = useMemo(() => {
    return (objectives || []).filter((o) => {
      const m = evaluateThreeWayMatchVariance(o.threeWayMatch, budgetMatchConfig, o.paymentBlocked);
      return m.hasPriceAlert || o.paymentBlocked || o.retentionGuarantee?.enabled;
    });
  }, [objectives, budgetMatchConfig]);

  const matchCriticalCount = matchExceptions.filter(
    (o) => o.paymentBlocked || evaluateThreeWayMatchVariance(o.threeWayMatch, budgetMatchConfig, o.paymentBlocked).hasPriceAlert
  ).length;

  // 3. Supplier KYC & Scoring
  const supplierRows = useMemo(
    () =>
      (suppliers || []).map((s) => ({
        supplier: s,
        metrics: computeSupplierMetrics(s, objectives, supplierGovernanceConfig, comexConfig)
      })),
    [suppliers, objectives, supplierGovernanceConfig, comexConfig]
  );
  const kycAlertCount = supplierRows.filter((r) => r.metrics.expiredKycDocs.length > 0).length;

  // 4. Budgets & Contracts
  const budgetRows = useMemo(
    () =>
      (budgets || []).map((b) => ({
        envelope: b,
        stats: computeBudgetConsumption(b, objectives, comexConfig)
      })),
    [budgets, objectives, comexConfig]
  );
  const budgetOverCount = budgetRows.filter((r) => r.stats.availableDZD < 0).length;

  const contractRows = useMemo(
    () =>
      (frameworkContracts || []).map((c) => ({
        contract: c,
        stats: computeContractConsumption(c, objectives, comexConfig)
      })),
    [frameworkContracts, objectives, comexConfig]
  );

  const activeDelegations = useMemo(() => (delegations || []).filter((d) => d.isActive), [delegations]);

  const automatedOperations = useMemo(
    () =>
      (objectives || [])
        .filter((o) => Boolean(o.recurrence) && o.status !== 'Annulé')
        .sort((a, b) => {
          const activeDiff = Number(Boolean(b.recurrence?.isActive)) - Number(Boolean(a.recurrence?.isActive));
          if (activeDiff !== 0) return activeDiff;
          return new Date(a.recurrence!.nextGenerationDate).getTime() - new Date(b.recurrence!.nextGenerationDate).getTime();
        }),
    [objectives]
  );
  const activeAutomatedCount = automatedOperations.filter((o) => o.recurrence?.isActive).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Registres (Fournisseurs, Budgets, Imports)"
      size="full"
      testId="business-registries-modal"
      headerRight={
        canConfigure ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onClose();
              navigate('/workflow-settings?section=governance-doa');
            }}
          >
            <Settings2 className="h-3.5 w-3.5" /> Paramétrer les règles
          </Button>
        ) : undefined
      }
    >
      <SmartDrawerGroup className="flex h-full flex-col overflow-hidden">
        <SmartDrawerToolbar />
        <div className="flex-1 space-y-3 overflow-y-auto p-6 custom-scrollbar">
          {/* 1. COMEX Registry */}
          <SmartDrawer
            id="reg-comex"
            title="COMEX · Surestaries, Apurements Bancaires (D10) & Cautions"
            icon={<Anchor className="h-3.5 w-3.5" />}
            heavy
            hasAlert={comexCriticalCount > 0}
            alertLabel={`${comexCriticalCount} suivi(s) prioritaire(s)`}
            hasChange={comexItems.length > 0}
            totalItems={comexItems.length}
            lastStep={
              comexItems.length > 0
                ? `${comexItems.length} dossier(s) COMEX · ${comexCriticalCount} à traiter`
                : 'Aucun dossier COMEX actif'
            }
          >
            {comexItems.length === 0 ? (
              <p className="text-xs text-slate-400">Aucun dossier COMEX enregistré.</p>
            ) : (
              <div className="space-y-2">
                {comexItems.map(({ obj, demurrage }) => (
                  <button
                    key={obj.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOperation(obj.id);
                    }}
                    className="liquid-surface flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-left text-xs hover:border-emerald-500/40"
                  >
                    <div>
                      <p className="font-semibold text-[var(--foreground)]">{obj.title}</p>
                      <p className="text-[11px] text-slate-400">
                        Dom: {obj.comexData?.domiciliationNumber || '—'} · D10: {obj.comexData?.d10Number || '—'} · Port:{' '}
                        {obj.comexData?.portName || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {demurrage.active && (
                        <Badge variant={demurrage.level === 'critical' ? 'destructive' : 'warning'}>
                          {demurrage.overdueDays > 0
                            ? `Surestaries +${demurrage.overdueDays}j`
                            : `Franchise ${demurrage.remainingFreeDays}j`}
                        </Badge>
                      )}
                      <Badge variant={obj.comexData?.bankClearanceStatus === 'Apuré' ? 'success' : 'secondary'}>
                        {obj.comexData?.bankClearanceStatus || 'Non apuré'}
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </SmartDrawer>

          {/* 2. 3-Way Match & Retention Guarantees */}
          <SmartDrawer
            id="reg-match"
            title="3-Way Match, Paiements Bloqués & Retenues de Garantie"
            icon={<PackageCheck className="h-3.5 w-3.5" />}
            heavy
            hasAlert={matchCriticalCount > 0}
            alertLabel={`${matchCriticalCount} anomalie(s)`}
            hasChange={matchExceptions.length > 0}
            totalItems={matchExceptions.length}
            lastStep={
              matchExceptions.length > 0
                ? `${matchExceptions.length} dossier(s) suivi(s) · ${matchCriticalCount} bloqué(s)/écart`
                : 'Aucune anomalie 3-Way Match ni retenue active'
            }
          >
            {matchExceptions.length === 0 ? (
              <p className="text-xs text-slate-400">Aucun écart 3-Way Match ni retenue de garantie active.</p>
            ) : (
              <div className="space-y-2">
                {matchExceptions.map((obj) => {
                  const m = evaluateThreeWayMatchVariance(obj.threeWayMatch, budgetMatchConfig, obj.paymentBlocked);
                  return (
                    <button
                      key={obj.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenOperation(obj.id);
                      }}
                      className="liquid-surface flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-left text-xs hover:border-emerald-500/40"
                    >
                      <div>
                        <p className="font-semibold text-[var(--foreground)]">{obj.title}</p>
                        <p className="text-[11px] text-slate-400">
                          BC {obj.threeWayMatch?.poNumber || '—'} · Facture {obj.threeWayMatch?.invoiceNumber || '—'}
                          {obj.retentionGuarantee?.enabled
                            ? ` · Retenue ${obj.retentionGuarantee.retainedAmountDZD.toLocaleString('fr-FR')} DZD (levée ${obj.retentionGuarantee.releaseDueDate || '—'})`
                            : ''}
                        </p>
                      </div>
                      <Badge variant={m.hasPriceAlert || obj.paymentBlocked ? 'destructive' : 'warning'}>
                        {m.computedStatus}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            )}
          </SmartDrawer>

          {/* 3. Suppliers KYC & Scoring */}
          <SmartDrawer
            id="reg-suppliers"
            title="Fournisseurs · Scoring OTD & Conformité KYC"
            icon={<Building2 className="h-3.5 w-3.5" />}
            heavy
            hasAlert={kycAlertCount > 0}
            alertLabel={`${kycAlertCount} KYC expiré(s)`}
            hasChange={supplierRows.length > 0}
            totalItems={supplierRows.length}
            lastStep={
              supplierRows.length > 0
                ? `${supplierRows.length} fournisseur(s) référencé(s)`
                : 'Aucun fournisseur référencé'
            }
          >
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {supplierRows.map(({ supplier, metrics }) => (
                <div key={supplier.id} className="liquid-surface flex items-center justify-between rounded-xl p-3 text-xs">
                  <div>
                    <p className="font-semibold text-[var(--foreground)]">{supplier.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {supplier.status} · OTD {metrics.otdPct}% · {metrics.totalSpendDZD.toLocaleString('fr-FR')} DZD
                    </p>
                  </div>
                  <Badge variant={metrics.grade === 'A' ? 'success' : metrics.grade === 'D' ? 'destructive' : 'warning'}>
                    {metrics.score}/100 ({metrics.grade})
                  </Badge>
                </div>
              ))}
            </div>
          </SmartDrawer>

          {/* 4. Budgets & Framework Contracts */}
          <SmartDrawer
            id="reg-budgets"
            title="Enveloppes Budgétaires & Contrats-Cadres"
            icon={<Wallet className="h-3.5 w-3.5" />}
            heavy
            hasAlert={budgetOverCount > 0}
            alertLabel={`${budgetOverCount} dépassement(s)`}
            hasChange={budgetRows.length > 0 || contractRows.length > 0}
            totalItems={budgetRows.length + contractRows.length}
            lastStep={`${budgetRows.length} enveloppe(s) · ${contractRows.length} contrat(s)-cadre(s)`}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-400">Enveloppes Budgétaires</p>
                {budgetRows.map(({ envelope, stats }) => (
                  <div key={envelope.id} className="liquid-surface rounded-xl p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-[var(--foreground)]">
                        {siteMap.get(envelope.siteId) || envelope.siteId} · {envelope.department} ({envelope.category})
                      </span>
                      <span className={stats.availableDZD < 0 ? 'font-bold text-red-600' : 'text-emerald-700'}>
                        {stats.utilizationPct}%
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                      Dispo : {stats.availableDZD.toLocaleString('fr-FR')} / {envelope.allocatedAmountDZD.toLocaleString('fr-FR')} DZD
                    </p>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                  <FileSignature className="h-3.5 w-3.5" /> Contrats-Cadres Annuels
                </p>
                {contractRows.map(({ contract, stats }) => (
                  <div key={contract.id} className="liquid-surface rounded-xl p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-[var(--foreground)]">
                        {contract.reference} · {contract.title}
                      </span>
                      <span className="font-semibold text-emerald-700">{stats.utilizationPct}%</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                      {supplierMap.get(contract.supplierId) || 'Fournisseur'} · Reste{' '}
                      {stats.remainingDZD.toLocaleString('fr-FR')} DZD · Fin {contract.endDate}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </SmartDrawer>

          {/* 5. Automated / Recurring Operations Registry */}
          <SmartDrawer
            id="reg-automations"
            title="Opérations Automatisées (Récurrences Planifiées)"
            icon={<Repeat className="h-3.5 w-3.5" />}
            hasChange={activeAutomatedCount > 0}
            totalItems={automatedOperations.length}
            lastStep={
              automatedOperations.length > 0
                ? `${activeAutomatedCount} active(s) sur ${automatedOperations.length} planifiée(s)`
                : 'Aucune opération automatisée configurée'
            }
          >
            {automatedOperations.length === 0 ? (
              <p className="text-xs text-slate-400">
                Aucune opération récurrente configurée. Activez l’automatisation lors de la création ou dans la fiche
                d’une opération.
              </p>
            ) : (
              <div className="space-y-2">
                {automatedOperations.map((obj) => (
                  <button
                    key={obj.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOperation(obj.id);
                    }}
                    className="liquid-surface flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-left text-xs hover:border-emerald-500/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[var(--foreground)]">{obj.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {formatRecurrenceSummaryFr(obj.recurrence)} · Prochaine :{' '}
                        {obj.recurrence?.nextGenerationDate &&
                        !Number.isNaN(new Date(obj.recurrence.nextGenerationDate).getTime())
                          ? format(new Date(obj.recurrence.nextGenerationDate), 'dd MMM yyyy', { locale: fr })
                          : '—'}
                        {' · '}
                        {obj.recurrence?.generatedCount || 0} créée(s)
                      </p>
                    </div>
                    <Badge variant={obj.recurrence?.isActive ? 'success' : 'warning'}>
                      {obj.recurrence?.isActive ? 'Active' : 'En pause'}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </SmartDrawer>

          {/* 6. Active Interim Delegations */}
          <SmartDrawer
            id="reg-delegations"
            title="Délégations d’Intérim Actives"
            icon={<UserCheck className="h-3.5 w-3.5" />}
            hasChange={activeDelegations.length > 0}
            totalItems={activeDelegations.length}
            lastStep={
              activeDelegations.length > 0
                ? `${activeDelegations.length} suppléance(s) configurée(s)`
                : 'Aucune suppléance active'
            }
          >
            <div className="space-y-2">
              {activeDelegations.map((d) => (
                <div key={d.id} className="liquid-surface flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs">
                  <span>
                    <strong>{userMap.get(d.delegatorId) || d.delegatorId}</strong> → suppléé par{' '}
                    <strong className="text-emerald-700">{userMap.get(d.delegateId) || d.delegateId}</strong> ({d.reason})
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {d.startDate} → {d.endDate}
                  </span>
                </div>
              ))}
            </div>
          </SmartDrawer>
        </div>
      </SmartDrawerGroup>
    </Modal>
  );
}
