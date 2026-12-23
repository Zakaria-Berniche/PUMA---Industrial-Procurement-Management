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
    <div className="space-y-4">
      {/* Fournisseur */}
      {supplierGovernanceConfig.suppliersModuleEnabled && (suppliers || []).length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-300">Fournisseur enregistré</label>
            {supplierGovernanceConfig.enforceApprovedSupplier && (
              <span className="text-[10px] font-semibold text-amber-600">Statut « Agréé » requis</span>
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
            className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
          >
            <option value="">Saisie libre</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.status})
              </option>
            ))}
          </select>

          {selectedSupplier && supplierMetrics && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-1.5 text-[11px]">
              <Badge variant={selectedSupplier.status === 'Agréé' ? 'success' : 'warning'} className="text-[10px]">
                {selectedSupplier.status}
              </Badge>
              <span className="font-semibold text-[var(--foreground)]">Note {supplierMetrics.score}/100</span>
              <span className="text-slate-400">Ponctualité {supplierMetrics.otdPct}%</span>
              {supplierMetrics.expiredKycDocs.length > 0 && (
                <span className="flex items-center gap-1 font-semibold text-red-600">
                  <AlertTriangle className="h-3 w-3" /> Documents expirés ({supplierMetrics.expiredKycDocs.join(', ')})
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-300">Nom du fournisseur</label>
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
            className="liquid-input h-9.5 w-full rounded-xl px-3 text-xs text-[var(--foreground)] placeholder:text-slate-400"
            placeholder="Ex. Atlas Industriel"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-300">Référence interne</label>
          <input
            {...register('internalReference')}
            type="text"
            className="liquid-input h-9.5 w-full rounded-xl px-3 font-mono text-xs text-[var(--foreground)] placeholder:text-slate-400"
            placeholder="Ex. DA-2026-001"
          />
        </div>
      </div>

      {/* Montants & Devise */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-300">N° de devis</label>
          <input
            {...register('quoteNumber')}
            type="text"
            className="liquid-input h-9.5 w-full rounded-xl px-3 font-mono text-xs text-[var(--foreground)] placeholder:text-slate-400"
            placeholder="DEV-000"
          />
        </div>
        {businessRulesConfig.trackSavingsEnabled && (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-300">Budget prévu</label>
            <input
              {...register('initialEstimateAmount')}
              type="number"
              className="liquid-input h-9.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)] placeholder:text-slate-400"
              placeholder="0"
            />
          </div>
        )}
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-300">Montant devis</label>
          <input
            {...register('quoteAmount')}
            type="number"
            className="liquid-input h-9.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)] placeholder:text-slate-400"
            placeholder="0"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-300">Devise</label>
          <select
            {...register('currency')}
            className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-2.5 text-xs text-[var(--foreground)]"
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
          Économie estimée : {savingsDZD >= 0 ? '+' : ''}
          {savingsDZD.toLocaleString('fr-FR')} DZD
        </div>
      )}

      {/* Budget & Contrat-cadre */}
      {budgetMatchConfig.budgetControlEnabled && (
        <div className="space-y-2.5 border-t border-[var(--surface-hairline)] pt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Wallet className="h-3.5 w-3.5 text-blue-500" /> Type de budget
              </label>
              <select
                {...register('budgetCategory')}
                className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
              >
                <option value="OPEX">Budget courant (OPEX)</option>
                <option value="CAPEX">Investissement (CAPEX)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <FileSignature className="h-3.5 w-3.5 text-amber-500" /> Contrat-cadre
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
                className="liquid-input h-9 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
              >
                <option value="">Aucun</option>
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
                Budget {matchingBudget.department} : {budgetStats.availableDZD.toLocaleString('fr-FR')} DZD disponibles
              </span>
              {wouldExceedBudget && (
                <span className="font-bold">
                  {budgetMatchConfig.budgetBlockOnExceed ? 'Dépassement bloquant' : 'Dépassement'}
                </span>
              )}
            </div>
          )}

          {contractStats && selectedContract && (
            <div className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-slate-300 tabular-nums">
              Contrat <strong>{selectedContract.reference}</strong> : reste{' '}
              <strong>{contractStats.remainingDZD.toLocaleString('fr-FR')} DZD</strong> ({contractStats.utilizationPct}% utilisé)
            </div>
          )}
        </div>
      )}
    </div>
  );
}
