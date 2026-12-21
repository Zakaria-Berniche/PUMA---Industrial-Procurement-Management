import React from 'react';
import { useFormContext } from 'react-hook-form';

export function TaskFinancials() {
  const { register } = useFormContext();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-amber-500" />
          <h3 className="text-base font-semibold text-slate-50">Informations commerciales</h3>
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Fournisseur suggéré</label>
            <input
              {...register('supplierName')}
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

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">N° Devis</label>
            <input
              {...register('quoteNumber')}
              type="text"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 font-mono text-sm placeholder:text-slate-400"
              placeholder="DEV-000"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Montant estimé</label>
            <input
              {...register('quoteAmount')}
              type="number"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm tabular-nums placeholder:text-slate-400"
              placeholder="0.00"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Devise</label>
            <select
              {...register('currency')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              <option value="DZD">DZD (DA)</option>
              <option value="EUR">EUR (€)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
