import React, { useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { FileText, Save, RefreshCw, Palette } from 'lucide-react';
import { ReportConfig } from '../../types';

export const ReportSettings: React.FC = () => {
  const { reportConfig, updateReportConfig } = useStore();
  const [localConfig, setLocalConfig] = useState<ReportConfig>(reportConfig);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    await updateReportConfig(localConfig);
    setIsSaving(false);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <CardTitle className="text-lg">Design des rapports PDF</CardTitle>
            <CardDescription>Personnalisez la charte visuelle de vos documents exportés</CardDescription>
          </div>
        </div>
        <Button type="button" onClick={handleSave} disabled={isSaving}>
          {isSaving ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          Enregistrer
        </Button>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-5">
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Palette className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Couleurs de la marque
              </label>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <span className="text-xs text-slate-400">Primaire</span>
                  <div className="flex items-center gap-2">
                    <input
                      id="primary-color-picker"
                      title="Sélecteur de couleur primaire"
                      type="color"
                      value={localConfig.primaryColor}
                      onChange={(e) => setLocalConfig({ ...localConfig, primaryColor: e.target.value })}
                      className="h-10 w-10 cursor-pointer rounded-lg border border-[var(--surface-hairline-strong)] bg-transparent p-0.5"
                    />
                    <input
                      id="primary-color-hex"
                      title="Code hexadécimal couleur primaire"
                      placeholder="#E10600"
                      type="text"
                      value={localConfig.primaryColor}
                      onChange={(e) => setLocalConfig({ ...localConfig, primaryColor: e.target.value })}
                      className="liquid-input min-h-[40px] flex-1 rounded-xl px-3 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-xs text-slate-400">Secondaire</span>
                  <div className="flex items-center gap-2">
                    <input
                      id="secondary-color-picker"
                      title="Sélecteur de couleur secondaire"
                      type="color"
                      value={localConfig.secondaryColor}
                      onChange={(e) => setLocalConfig({ ...localConfig, secondaryColor: e.target.value })}
                      className="h-10 w-10 cursor-pointer rounded-lg border border-[var(--surface-hairline-strong)] bg-transparent p-0.5"
                    />
                    <input
                      id="secondary-color-hex"
                      title="Code hexadécimal couleur secondaire"
                      placeholder="#0F172A"
                      type="text"
                      value={localConfig.secondaryColor}
                      onChange={(e) => setLocalConfig({ ...localConfig, secondaryColor: e.target.value })}
                      className="liquid-input min-h-[40px] flex-1 rounded-xl px-3 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-font" className="text-xs font-semibold text-slate-300">
                Typographie PDF
              </label>
              <select
                id="report-font"
                value={localConfig.fontFamily}
                onChange={(e) => setLocalConfig({ ...localConfig, fontFamily: e.target.value })}
                className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
              >
                <option value="helvetica">Helvetica (Moderne)</option>
                <option value="times">Times New Roman (Institutionnel)</option>
                <option value="courier">Courier (Technique)</option>
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Visibilité des sections
            </label>
            <div className="liquid-surface space-y-3 rounded-2xl p-4">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-sm text-slate-200">Afficher l’en-tête</span>
                <input
                  type="checkbox"
                  checked={localConfig.showHeader}
                  onChange={(e) => setLocalConfig({ ...localConfig, showHeader: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between border-t border-[var(--surface-hairline)] pt-3">
                <span className="text-sm text-slate-200">Afficher le bas de page</span>
                <input
                  type="checkbox"
                  checked={localConfig.showFooter}
                  onChange={(e) => setLocalConfig({ ...localConfig, showFooter: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="footer-text" className="text-xs font-semibold text-slate-300">
                Texte de bas de page
              </label>
              <textarea
                id="footer-text"
                value={localConfig.footerText}
                onChange={(e) => setLocalConfig({ ...localConfig, footerText: e.target.value })}
                rows={3}
                className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-xs placeholder:text-slate-400"
                placeholder="Ex. Document confidentiel — Tous droits réservés"
              />
            </div>
          </div>
        </div>

        {/* Clean CSP-safe Document Structure Preview */}
        <div className="rounded-2xl border border-[var(--surface-hairline-strong)] bg-white p-6 text-slate-900 shadow-md">
          <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white">
                PDF
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {localConfig.showHeader ? 'Rapport d’opération PUMA' : '(En-tête masqué)'}
                </p>
                <p className="font-mono text-[11px] text-slate-500">
                  Police : {localConfig.fontFamily} · Primaire {localConfig.primaryColor} · Secondaire {localConfig.secondaryColor}
                </p>
              </div>
            </div>
          </div>
          <div className="mb-6 space-y-2">
            <div className="h-2 w-full rounded bg-slate-100" />
            <div className="h-2 w-5/6 rounded bg-slate-100" />
            <div className="h-2 w-2/3 rounded bg-slate-100" />
          </div>
          {localConfig.showFooter && (
            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-[11px] text-slate-500">
              <span className="truncate">{localConfig.footerText || 'Pied de page personnalisé'}</span>
              <span className="shrink-0 font-mono">Page 1 / 1</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
