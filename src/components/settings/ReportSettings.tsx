import React, { useMemo, useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { FileText, Save, RefreshCw, Palette, ExternalLink, Layers } from 'lucide-react';
import { ReportConfig } from '../../types';
import { generateSamplePreviewPDF } from '../../lib/pdfGenerator';

export const ReportSettings: React.FC = () => {
  const { reportConfig, companyInfo, updateReportConfig, showToast } = useStore();

  const normalizedInitial = useMemo<ReportConfig>(
    () => ({
      ...reportConfig,
      openMode: reportConfig.openMode ?? 'new_tab',
      pageSize: reportConfig.pageSize ?? 'a4',
      orientation: reportConfig.orientation ?? 'portrait',
      comexOrientation: reportConfig.comexOrientation ?? 'landscape',
      includeRiskAnalysis: reportConfig.includeRiskAnalysis ?? true,
      includeWorkflowTable: reportConfig.includeWorkflowTable ?? true,
      includeAuditTrail: reportConfig.includeAuditTrail ?? true,
      includeAttachments: reportConfig.includeAttachments ?? true,
      includeFinancials: reportConfig.includeFinancials ?? true
    }),
    [reportConfig]
  );

  const [localConfig, setLocalConfig] = useState<ReportConfig>(normalizedInitial);
  const [isSaving, setIsSaving] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify(localConfig) !== JSON.stringify(normalizedInitial),
    [localConfig, normalizedInitial]
  );

  const handleSave = async () => {
    setIsSaving(true);
    await updateReportConfig(localConfig);
    setIsSaving(false);
    showToast({ message: 'Configuration des exports PDF enregistrée', type: 'success' });
  };

  const sectionToggles: Array<{
    key: 'includeRiskAnalysis' | 'includeWorkflowTable' | 'includeAuditTrail' | 'includeAttachments' | 'includeFinancials';
    label: string;
    desc: string;
  }> = [
    { key: 'includeRiskAnalysis', label: 'Analyse de risque Smart Watcher', desc: 'Barre de score et niveau de risque global' },
    { key: 'includeWorkflowTable', label: 'Plan d’action & étapes de workflow', desc: 'Tableau des étapes, responsables et validations' },
    { key: 'includeAuditTrail', label: 'Journal de traçabilité (Audit Trail)', desc: '15 derniers événements horodatés de la fiche' },
    { key: 'includeAttachments', label: 'Inventaire des pièces jointes', desc: 'Liste des documents déposés dans le classeur' },
    { key: 'includeFinancials', label: 'Données financières & devis', desc: 'Montants estimés et synthèses budgétaires' }
  ];

  return (
    <div className="space-y-4">
      {/* Single Sticky Section Header */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
            <FileText className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">Apparence & Rapports PDF</h2>
              {isDirty && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  Modifié
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Charte graphique des exports, format papier, mode d’ouverture et sections incluses
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => generateSamplePreviewPDF(localConfig, companyInfo)}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Aperçu PDF
          </Button>
          <Button type="button" size="sm" onClick={handleSave} disabled={isSaving || !isDirty}>
            {isSaving ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Enregistrer
          </Button>
        </div>
      </div>

      {/* Full-Width 2-Column Layout */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Palette className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              Charte, format & typographie
            </CardTitle>
            <CardDescription className="text-xs">
              Identité visuelle appliquée aux fiches opérations, analyses et synthèses COMEX
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="liquid-surface space-y-1.5 rounded-2xl p-3.5">
                <label htmlFor="pdf-open-mode" className="text-xs font-semibold text-slate-100">
                  Action à la génération
                </label>
                <select
                  id="pdf-open-mode"
                  value={localConfig.openMode || 'new_tab'}
                  onChange={(e) =>
                    setLocalConfig({ ...localConfig, openMode: e.target.value as 'new_tab' | 'download' })
                  }
                  className="liquid-input h-9 w-full cursor-pointer rounded-xl px-2.5 text-xs font-medium"
                >
                  <option value="new_tab">Ouvrir dans un nouvel onglet</option>
                  <option value="download">Télécharger directement</option>
                </select>
              </div>

              <div className="liquid-surface space-y-1.5 rounded-2xl p-3.5">
                <label htmlFor="report-font" className="text-xs font-semibold text-slate-100">
                  Typographie PDF
                </label>
                <select
                  id="report-font"
                  value={localConfig.fontFamily}
                  onChange={(e) => setLocalConfig({ ...localConfig, fontFamily: e.target.value })}
                  className="liquid-input h-9 w-full cursor-pointer rounded-xl px-2.5 text-xs font-medium"
                >
                  <option value="helvetica">Helvetica (Moderne)</option>
                  <option value="times">Times New Roman (Institutionnel)</option>
                  <option value="courier">Courier (Technique)</option>
                </select>
              </div>
            </div>

            <div className="liquid-surface space-y-2 rounded-2xl p-3.5">
              <label htmlFor="pdf-page-size" className="text-xs font-semibold text-slate-100">
                Format de page & orientations
              </label>
              <div className="grid grid-cols-3 gap-2">
                <select
                  id="pdf-page-size"
                  aria-label="Format papier"
                  value={localConfig.pageSize || 'a4'}
                  onChange={(e) => setLocalConfig({ ...localConfig, pageSize: e.target.value as 'a4' | 'letter' })}
                  className="liquid-input h-9 cursor-pointer rounded-xl px-2 text-xs font-medium"
                >
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                </select>
                <select
                  aria-label="Orientation fiche"
                  value={localConfig.orientation || 'portrait'}
                  onChange={(e) =>
                    setLocalConfig({ ...localConfig, orientation: e.target.value as 'portrait' | 'landscape' })
                  }
                  className="liquid-input h-9 cursor-pointer rounded-xl px-2 text-xs font-medium"
                >
                  <option value="portrait">Fiche : Portrait</option>
                  <option value="landscape">Fiche : Paysage</option>
                </select>
                <select
                  aria-label="Orientation COMEX"
                  value={localConfig.comexOrientation || 'landscape'}
                  onChange={(e) =>
                    setLocalConfig({ ...localConfig, comexOrientation: e.target.value as 'landscape' | 'portrait' })
                  }
                  className="liquid-input h-9 cursor-pointer rounded-xl px-2 text-xs font-medium"
                >
                  <option value="landscape">COMEX : Paysage</option>
                  <option value="portrait">COMEX : Portrait</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-300">Couleur primaire</span>
                <div className="flex items-center gap-2">
                  <input
                    id="primary-color-picker"
                    title="Sélecteur de couleur primaire"
                    type="color"
                    value={localConfig.primaryColor}
                    onChange={(e) => setLocalConfig({ ...localConfig, primaryColor: e.target.value })}
                    className="h-9 w-9 cursor-pointer rounded-lg border border-[var(--surface-hairline-strong)] bg-transparent p-0.5"
                  />
                  <input
                    id="primary-color-hex"
                    title="Code hexadécimal couleur primaire"
                    placeholder="#10B981"
                    type="text"
                    value={localConfig.primaryColor}
                    onChange={(e) => setLocalConfig({ ...localConfig, primaryColor: e.target.value })}
                    className="liquid-input h-9 flex-1 rounded-xl px-3 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-300">Couleur secondaire</span>
                <div className="flex items-center gap-2">
                  <input
                    id="secondary-color-picker"
                    title="Sélecteur de couleur secondaire"
                    type="color"
                    value={localConfig.secondaryColor}
                    onChange={(e) => setLocalConfig({ ...localConfig, secondaryColor: e.target.value })}
                    className="h-9 w-9 cursor-pointer rounded-lg border border-[var(--surface-hairline-strong)] bg-transparent p-0.5"
                  />
                  <input
                    id="secondary-color-hex"
                    title="Code hexadécimal couleur secondaire"
                    placeholder="#0F172A"
                    type="text"
                    value={localConfig.secondaryColor}
                    onChange={(e) => setLocalConfig({ ...localConfig, secondaryColor: e.target.value })}
                    className="liquid-input h-9 flex-1 rounded-xl px-3 font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="liquid-surface space-y-2.5 rounded-2xl p-3.5">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-xs font-medium text-slate-200">Afficher l’en-tête institutionnel</span>
                <input
                  type="checkbox"
                  checked={localConfig.showHeader}
                  onChange={(e) => setLocalConfig({ ...localConfig, showHeader: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between border-t border-[var(--surface-hairline)] pt-2.5">
                <span className="text-xs font-medium text-slate-200">Afficher le bas de page et pagination</span>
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
                rows={2}
                className="liquid-input w-full resize-none rounded-xl px-3.5 py-2 text-xs placeholder:text-slate-400"
                placeholder="Ex. Document confidentiel — Tous droits réservés"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-6">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-blue-500" aria-hidden="true" />
              Sections incluses dans les exports PDF
            </CardTitle>
            <CardDescription className="text-xs">
              Contrôle granulaire des blocs exportés dans les dossiers opérationnels et rapports COMEX
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
              {sectionToggles.map((sec) => (
                <label
                  key={sec.key}
                  className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--surface-glass)]"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-100">{sec.label}</p>
                    <p className="text-xs text-slate-400">{sec.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localConfig[sec.key] !== false}
                    onChange={(e) => setLocalConfig({ ...localConfig, [sec.key]: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
