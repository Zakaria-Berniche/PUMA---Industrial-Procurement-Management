import React, { useMemo } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { AlertTriangle, CheckCircle2, FileSignature, TrendingDown, Wallet } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { normalizeShortText } from '../../lib/textNormalization';
import {
  computeBudgetConsumption,
  computeContractConsumption,
  computeSupplierMetrics,
  convertAmountToDZD
} from '../../lib/businessLogic';
import { Badge } from '../ui/badge';

export function TaskFinancials() {
  const { register, setValue, control } = useFormContext();
  const {
    inputGovernance,
    suppliers,
    supplierGovernanceConfig,
    budgets,
    budgetMatchConfig,
    frameworkContracts,
    objectives,
    comexConfig,
    businessRulesConfig
  } = useStore();

  const supplierReg = register('supplierName');
  const watchedSupplierId = useWatch({ control, name: 'supplierId' }) as string | undefined;
  const watchedContractId = useWatch({ control, name: 'frameworkContractId' }) as string | undefined;
  const watchedSiteId = useWatch({ control, name: 'siteId' }) as string | undefined;
  const watchedDept = useWatch({ control, name: 'department' }) as string | undefined;
  const watchedBudgetCat = (useWatch({ control, name: 'budgetCategory' }) as 'OPEX' | 'CAPEX' | undefined) || 'OPEX';
  const watchedAmount = parseFloat(String(useWatch({ control, name: 'quoteAmount' }) || '0')) || 0;
  const watchedEstimate = parseFloat(String(useWatch({ control, name: 'initialEstimateAmount' }) || '0')) || 0;
  const watchedCurrency = (useWatch({ control, name: 'currency' }) as string | undefined) || 'DZD';

  const selectedSupplier = useMemo(
    () => (suppliers || []).find((s) => s.id === watchedSupplierId) || null,
    [suppliers, watchedSupplierId]
  );

  const supplierMetrics = useMemo(
    () =>
      selectedSupplier
        ? computeSupplierMetrics(selectedSupplier, objectives, supplierGovernanceConfig, comexConfig)
        : null,
    [selectedSupplier, objectives, supplierGovernanceConfig, comexConfig]
  );

  const matchingBudget = useMemo(() => {
    const year = new Date().getFullYear();
    return (budgets || []).find(
      (b) =>
        b.siteId === watchedSiteId &&
        b.department.toLowerCase() === (watchedDept || '').toLowerCase() &&
        b.fiscalYear === year &&
        b.category === watchedBudgetCat
    );
  }, [budgets, watchedSiteId, watchedDept, watchedBudgetCat]);

  const budgetStats = useMemo(
    () => (matchingBudget ? computeBudgetConsumption(matchingBudget, objectives, comexConfig) : null),
    [matchingBudget, objectives, comexConfig]
  );

  const amountDZD = convertAmountToDZD(watchedAmount, watchedCurrency, comexConfig);
  const wouldExceedBudget = Boolean(budgetStats && amountDZD > 0 && budgetStats.availableDZD - amountDZD < 0);

  const activeContracts = useMemo(
    () => (frameworkContracts || []).filter((c) => c.status === 'Actif' || c.status === 'En renouvellement'),
    [frameworkContracts]
  );

  const selectedContract = useMemo(
    () => activeContracts.find((c) => c.id === watchedContractId) || null,
    [activeContracts, watchedContractId]
  );

  const contractStats = useMemo(
    () => (selectedContract ? computeContractConsumption(selectedContract, objectives, comexConfig) : null),
    [selectedContract, objectives, comexConfig]
  );

  const savingsDZD =
    watchedEstimate > 0 && watchedAmount > 0
      ? convertAmountToDZD(watchedEstimate - watchedAmount, watchedCurrency, comexConfig)
      : 0;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-amber-500" />
          <h3 className="text-base font-semibold text-slate-50">Informations commerciales & Fournisseur</h3>
        </div>

        {/* Supplier Registry Picker + Free-text fallback */}
        <div className="liquid-surface space-y-4 rounded-2xl p-5">
          {supplierGovernanceConfig.suppliersModuleEnabled && (suppliers || []).length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Fournisseur référencé (KYC)</label>
                {supplierGovernanceConfig.enforceApprovedSupplier && (
                  <span className="text-[10px] font-semibold text-amber-600">Statut « Agréé » exigé</span>
                )}
              </div>
              <select
                value={watchedSupplierId || ''}
                onChange={(e) => {
                  const id = e.target.value;
                  setValue('supplierId', id, { shouldDirty: true });
                  const found = suppliers.find((s) => s.id === id);
                  if (found) setValue('supplierName', found.name, { shouldDirty: true });
                }}
                className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
              >
                <option value="">— Saisie libre / hors référentiel —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status} · {s.category})
                  </option>
                ))}
              </select>

              {selectedSupplier && supplierMetrics && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-[11px]">
                  <Badge variant={selectedSupplier.status === 'Agréé' ? 'success' : 'warning'} className="text-[10px]">
                    {selectedSupplier.status}
                  </Badge>
                  <span className="font-semibold text-[var(--foreground)]">
                    Score {supplierMetrics.score}/100 ({supplierMetrics.grade})
                  </span>
                  <span className="text-slate-400">OTD {supplierMetrics.otdPct}%</span>
                  {supplierMetrics.expiredKycDocs.length > 0 && (
                    <span className="flex items-center gap-1 font-semibold text-red-600">
                      <AlertTriangle className="h-3 w-3" /> KYC expiré ({supplierMetrics.expiredKycDocs.join(', ')})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Fournisseur suggéré</label>
              <input
                {...supplierReg}
                onBlur={(e) => {
                  const res = normalizeShortText(e.target.value, inputGovernance, {
                    stripTrailingPeriod: false,
                    filterSpecialChars: false
                  });
                  if (res.changed) setValue('supplierName', res.value, { shouldDirty: true });
                  supplierReg.onBlur(e);
                }}
                type="text"
                className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                placeholder="Ex. ABC Steel Ind."
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Réf. interne / ERP</label>
              <input
                {...register('internalReference')}
                type="text"
                className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 font-mono text-sm placeholder:text-slate-400"
                placeholder="Ex. PR-2026-001"
              />
            </div>
          </div>
        </div>

        {/* Amounts, Savings & Currency */}
        <div className="liquid-surface space-y-4 rounded-2xl p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">N° Devis</label>
              <input
                {...register('quoteNumber')}
                type="text"
                className="liquid-input min-h-[42px] w-full rounded-xl px-3 font-mono text-sm placeholder:text-slate-400"
                placeholder="DEV-000"
              />
            </div>
            {businessRulesConfig.trackSavingsEnabled && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Budget initial</label>
                <input
                  {...register('initialEstimateAmount')}
                  type="number"
                  className="liquid-input min-h-[42px] w-full rounded-xl px-3 text-sm tabular-nums placeholder:text-slate-400"
                  placeholder="0.00"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Montant devis</label>
              <input
                {...register('quoteAmount')}
                type="number"
                className="liquid-input min-h-[42px] w-full rounded-xl px-3 text-sm tabular-nums placeholder:text-slate-400"
                placeholder="0.00"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Devise</label>
              <select
                {...register('currency')}
                className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3 text-sm"
              >
                <option value="DZD">DZD (DA)</option>
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
          </div>

          {businessRulesConfig.trackSavingsEnabled && watchedEstimate > 0 && watchedAmount > 0 && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold tabular-nums ${
                savingsDZD >= 0 ? 'bg-emerald-500/12 text-emerald-700' : 'bg-red-500/12 text-red-600'
              }`}
            >
              <TrendingDown className="h-4 w-4" />
              Gain estimé (Savings) : {savingsDZD >= 0 ? '+' : ''}
              {savingsDZD.toLocaleString('fr-FR')} DZD
            </div>
          )}
        </div>

        {/* Budget Envelope & Framework Contract */}
        {budgetMatchConfig.budgetControlEnabled && (
          <div className="liquid-surface space-y-3 rounded-2xl p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Wallet className="h-3.5 w-3.5 text-blue-500" /> Nature budgétaire
                </label>
                <select
                  {...register('budgetCategory')}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
                >
                  <option value="OPEX">OPEX (Exploitation)</option>
                  <option value="CAPEX">CAPEX (Investissement)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <FileSignature className="h-3.5 w-3.5 text-amber-500" /> Contrat-Cadre rattaché
                </label>
                <select
                  value={watchedContractId || ''}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setValue('frameworkContractId', cid, { shouldDirty: true });
                    const ctr = activeContracts.find((c) => c.id === cid);
                    if (ctr) {
                      setValue('supplierId', ctr.supplierId, { shouldDirty: true });
                      const sup = suppliers.find((s) => s.id === ctr.supplierId);
                      if (sup) setValue('supplierName', sup.name, { shouldDirty: true });
                    }
                  }}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
                >
                  <option value="">— Aucun contrat-cadre —</option>
                  {activeContracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.reference} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {budgetStats && matchingBudget && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs tabular-nums ${
                  wouldExceedBudget
                    ? 'border border-red-500/30 bg-red-500/10 text-red-700'
                    : 'bg-emerald-500/10 text-emerald-700'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  {wouldExceedBudget ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Budget {matchingBudget.department} ({matchingBudget.category}) :{' '}
                  {budgetStats.availableDZD.toLocaleString('fr-FR')} DZD disponibles
                </span>
                {wouldExceedBudget && (
                  <span className="font-bold">
                    {budgetMatchConfig.budgetBlockOnExceed ? 'Dépassement bloquant' : 'Alerte dépassement'}
                  </span>
                )}
              </div>
            )}

            {contractStats && selectedContract && (
              <div className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-slate-300 tabular-nums">
                Plafond contrat <strong>{selectedContract.reference}</strong> : reste{' '}
                <strong>{contractStats.remainingDZD.toLocaleString('fr-FR')} DZD</strong> ({contractStats.utilizationPct}% consommé)
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
