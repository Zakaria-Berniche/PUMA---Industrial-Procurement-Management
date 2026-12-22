import React, { useMemo, useState } from 'react';
import { Anchor, Calculator, FileCheck2, Globe, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import type { ComexConfig, ComexDocTypeConfig } from '../../types';

export interface ComexSettingsProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export function ComexSettings({ canCreate = true, canEdit = true, canDelete = true }: ComexSettingsProps) {
  const { comexConfig, updateComexConfig, showToast } = useStore();
  const [draft, setDraft] = useState<ComexConfig>(() => ({ ...comexConfig }));
  const [isSaving, setIsSaving] = useState(false);

  const [newDocCode, setNewDocCode] = useState('');
  const [newDocLabel, setNewDocLabel] = useState('');
  const [newBank, setNewBank] = useState('');
  const [newForwarder, setNewForwarder] = useState('');
  const [newPort, setNewPort] = useState('');

  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(comexConfig), [draft, comexConfig]);

  const handleSave = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    const res = await updateComexConfig(draft);
    setIsSaving(false);
    showToast({
      message: res.ok ? 'Configuration COMEX enregistrée' : res.error || 'Échec de sauvegarde',
      type: res.ok ? 'success' : 'error'
    });
  };

  const addDocType = () => {
    const code = newDocCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    const label = newDocLabel.trim();
    if (!code || !label || draft.documentTypes.some((d) => d.code === code)) return;
    const item: ComexDocTypeConfig = {
      code,
      label,
      mandatoryForImport: true,
      mandatoryForExport: false,
      mandatoryForTempAdmission: false
    };
    setDraft({ ...draft, documentTypes: [...draft.documentTypes, item] });
    setNewDocCode('');
    setNewDocLabel('');
  };

  const toggleDocFlag = (
    code: string,
    field: 'mandatoryForImport' | 'mandatoryForExport' | 'mandatoryForTempAdmission'
  ) => {
    setDraft({
      ...draft,
      documentTypes: draft.documentTypes.map((d) => (d.code === code ? { ...d, [field]: !d[field] } : d))
    });
  };

  const addListTag = (key: 'banks' | 'forwarders' | 'ports', value: string, clear: () => void) => {
    const v = value.trim();
    if (!v || draft[key].includes(v)) return;
    setDraft({ ...draft, [key]: [...draft[key], v] });
    clear();
  };

  return (
    <div className="space-y-4">
      {/* Sticky Action Bar */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Configuration Métier COMEX (Liasse, Surestaries, Landed Cost & Douane)
            </h2>
            {isDirty && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Non enregistré
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Modifiez la liasse documentaire exigée, les franchises portuaires, taux de change de référence et référentiels COMEX
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isDirty && canEdit && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ ...comexConfig })}>
              Annuler
            </Button>
          )}
          {canEdit && (
            <Button type="button" size="sm" onClick={handleSave} disabled={isSaving || !isDirty}>
              {isSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Enregistrer
            </Button>
          )}
        </div>
      </div>

      {/* Activation + Surestaries + Landed Cost */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600">
                <Anchor className="h-4.5 w-4.5" />
              </div>
              <div>
                <CardTitle className="text-base">Franchises Portuaires, Surestaries & Apurements</CardTitle>
                <CardDescription className="text-xs">
                  Déclenchement des alertes critiques Demurrage/Detention et suivi bancaire D10
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Tiroir métier COMEX actif</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.comexModuleEnabled}
                  onChange={(e) => setDraft({ ...draft, comexModuleEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Bloquer clôture si liasse incomplète</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.enforceDocumentBundleOnClose}
                  onChange={(e) => setDraft({ ...draft, enforceDocumentBundleOnClose: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Alertes surestaries actives</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.demurrageAlertEnabled}
                  onChange={(e) => setDraft({ ...draft, demurrageAlertEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-medium text-[var(--foreground)]">
                <span>Calculateur Coût de Revient</span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.landedCostEnabled}
                  onChange={(e) => setDraft({ ...draft, landedCostEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Franchise portuaire par défaut</span>
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    disabled={!canEdit}
                    value={draft.defaultFreePortDays}
                    onChange={(e) => setDraft({ ...draft, defaultFreePortDays: Number(e.target.value) || 7 })}
                    className="liquid-input h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
                  />
                  <span>j</span>
                </div>
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Alerte avant fin franchise</span>
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={30}
                    disabled={!canEdit}
                    value={draft.demurrageWarningDaysBefore}
                    onChange={(e) => setDraft({ ...draft, demurrageWarningDaysBefore: Number(e.target.value) || 2 })}
                    className="liquid-input h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
                  />
                  <span>j</span>
                </div>
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Tarif surestaries / jour (DZD)</span>
                <input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={draft.defaultDailyDemurrageDZD}
                  onChange={(e) => setDraft({ ...draft, defaultDailyDemurrageDZD: Number(e.target.value) || 0 })}
                  className="liquid-input mt-1 h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
                />
              </div>
              <div className="liquid-surface rounded-xl p-3">
                <span className="text-slate-400">Délai alerte apurement D10</span>
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canEdit}
                    value={draft.bankClearanceAlertDays}
                    onChange={(e) => setDraft({ ...draft, bankClearanceAlertDays: Number(e.target.value) || 30 })}
                    className="liquid-input h-8 w-full rounded-lg px-2 text-right font-semibold tabular-nums"
                  />
                  <span>j</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <Calculator className="h-4.5 w-4.5" />
              </div>
              <div>
                <CardTitle className="text-base">Taux de Change & Coût de Revient (Landed Cost)</CardTitle>
                <CardDescription className="text-xs">
                  Paramètres par défaut utilisés pour la conversion DZD, le Spend Analysis et le calcul rendu usine
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Taux EUR → DZD</span>
              <input
                type="number"
                step="0.01"
                min={1}
                disabled={!canEdit}
                value={draft.fxRatesToDZD.EUR}
                onChange={(e) =>
                  setDraft({ ...draft, fxRatesToDZD: { ...draft.fxRatesToDZD, EUR: Number(e.target.value) || 145 } })
                }
                className="liquid-input mt-1.5 h-9 w-full rounded-xl px-3 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Taux USD → DZD</span>
              <input
                type="number"
                step="0.01"
                min={1}
                disabled={!canEdit}
                value={draft.fxRatesToDZD.USD}
                onChange={(e) =>
                  setDraft({ ...draft, fxRatesToDZD: { ...draft.fxRatesToDZD, USD: Number(e.target.value) || 135 } })
                }
                className="liquid-input mt-1.5 h-9 w-full rounded-xl px-3 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Droits de douane par défaut (%)</span>
              <input
                type="number"
                step="0.5"
                min={0}
                disabled={!canEdit}
                value={draft.defaultCustomsDutyPct}
                onChange={(e) => setDraft({ ...draft, defaultCustomsDutyPct: Number(e.target.value) || 0 })}
                className="liquid-input mt-1.5 h-9 w-full rounded-xl px-3 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface rounded-xl p-3">
              <span className="text-slate-400">Assurance transport (%)</span>
              <input
                type="number"
                step="0.1"
                min={0}
                disabled={!canEdit}
                value={draft.defaultInsurancePct}
                onChange={(e) => setDraft({ ...draft, defaultInsurancePct: Number(e.target.value) || 0 })}
                className="liquid-input mt-1.5 h-9 w-full rounded-xl px-3 text-right font-semibold tabular-nums"
              />
            </div>
            <div className="liquid-surface col-span-2 rounded-xl p-3">
              <span className="text-slate-400">Forfait frais transit / port par défaut (DZD)</span>
              <input
                type="number"
                min={0}
                disabled={!canEdit}
                value={draft.defaultTransitFeeDZD}
                onChange={(e) => setDraft({ ...draft, defaultTransitFeeDZD: Number(e.target.value) || 0 })}
                className="liquid-input mt-1.5 h-9 w-full rounded-xl px-3 text-right font-semibold tabular-nums"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Liasse Documentaire COMEX */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
              <FileCheck2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <CardTitle className="text-base">Liasse Documentaire COMEX ({draft.documentTypes.length} pièces)</CardTitle>
              <CardDescription className="text-xs">
                Définissez les pièces obligatoires par régime (Import, Export, Admission Temporaire)
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--surface-hairline)] text-[11px] text-slate-400">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Document</th>
                  <th className="px-3 py-2 text-center">Import</th>
                  <th className="px-3 py-2 text-center">Export</th>
                  <th className="px-3 py-2 text-center">Adm. Temp.</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {draft.documentTypes.map((doc) => (
                  <tr key={doc.code}>
                    <td className="py-2 pr-3 font-mono font-bold text-slate-300">{doc.code}</td>
                    <td className="py-2 pr-3 font-medium text-[var(--foreground)]">{doc.label}</td>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={doc.mandatoryForImport}
                        onChange={() => toggleDocFlag(doc.code, 'mandatoryForImport')}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </td>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={doc.mandatoryForExport}
                        onChange={() => toggleDocFlag(doc.code, 'mandatoryForExport')}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </td>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={doc.mandatoryForTempAdmission}
                        onChange={() => toggleDocFlag(doc.code, 'mandatoryForTempAdmission')}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </td>
                    <td className="py-2 text-right">
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              documentTypes: draft.documentTypes.filter((d) => d.code !== doc.code)
                            })
                          }
                          className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canCreate && (
            <div className="flex flex-wrap gap-2 pt-2">
              <input
                type="text"
                value={newDocCode}
                onChange={(e) => setNewDocCode(e.target.value)}
                placeholder="Code (ex. EUR1)"
                className="liquid-input h-9 w-36 rounded-xl px-3 font-mono text-xs uppercase"
              />
              <input
                type="text"
                value={newDocLabel}
                onChange={(e) => setNewDocLabel(e.target.value)}
                placeholder="Libellé de la pièce documentaire…"
                className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={addDocType}>
                <Plus className="h-3.5 w-3.5" /> Ajouter pièce
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Référentiels Banques / Transitaires / Ports */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {(
          [
            { key: 'banks', title: 'Banques domiciliataires', val: newBank, setVal: setNewBank, placeholder: 'Ex. BEA, CPA…' },
            { key: 'forwarders', title: 'Transitaires agréés', val: newForwarder, setVal: setNewForwarder, placeholder: 'Ex. Transit Alger…' },
            { key: 'ports', title: 'Ports & Aéroports', val: newPort, setVal: setNewPort, placeholder: 'Ex. Port de Mostaganem…' }
          ] as const
        ).map((block) => (
          <Card key={block.key}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Globe className="h-4 w-4 text-emerald-600" /> {block.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {draft[block.key].map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--foreground)]"
                  >
                    {item}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, [block.key]: draft[block.key].filter((x) => x !== item) })
                        }
                        className="cursor-pointer text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={block.val}
                    onChange={(e) => block.setVal(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && (e.preventDefault(), addListTag(block.key, block.val, () => block.setVal('')))
                    }
                    placeholder={block.placeholder}
                    className="liquid-input h-8 flex-1 rounded-xl px-2.5 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => addListTag(block.key, block.val, () => block.setVal(''))}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
