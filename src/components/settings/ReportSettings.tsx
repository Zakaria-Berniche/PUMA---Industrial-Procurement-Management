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
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Design & comportement des exports PDF</CardTitle>
              <CardDescription>
                Mode d’ouverture, format papier, charte graphique et contrôle fin des sections exportées
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => generateSamplePreviewPDF(localConfig, companyInfo)}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Aperçu nouvel onglet
            </Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={isSaving || !isDirty}>
              {isSaving ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              Enregistrer
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Behavior & Page Geometry */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="liquid-surface space-y-1.5 rounded-2xl p-4">
              <label htmlFor="pdf-open-mode" className="text-xs font-semibold text-slate-100">
                Action à la génération d’un PDF
              </label>
              <p className="text-[11px] text-slate-400">
                Ouvre le lecteur PDF dans un nouvel onglet sans téléchargement forcé
              </p>
              <select
                id="pdf-open-mode"
                value={localConfig.openMode || 'new_tab'}
                onChange={(e) =>
                  setLocalConfig({ ...localConfig, openMode: e.target.value as 'new_tab' | 'download' })
                }
                className="liquid-input mt-2 h-10 w-full cursor-pointer rounded-xl px-3 text-xs font-medium"
              >
                <option value="new_tab">Ouvrir dans un nouvel onglet (recommandé)</option>
                <option value="download">Télécharger directement le fichier</option>
              </select>
            </div>

            <div className="liquid-surface space-y-1.5 rounded-2xl p-4">
              <label htmlFor="pdf-page-size" className="text-xs font-semibold text-slate-100">
                Format de page & orientations
              </label>
              <p className="text-[11px] text-slate-400">Appliqué aux fiches opérations, analyses et COMEX</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <select
                  id="pdf-page-size"
                  aria-label="Format papier"
                  value={localConfig.pageSize || 'a4'}
                  onChange={(e) => setLocalConfig({ ...localConfig, pageSize: e.target.value as 'a4' | 'letter' })}
                  className="liquid-input h-10 cursor-pointer rounded-xl px-2 text-xs font-medium"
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
                  className="liquid-input h-10 cursor-pointer rounded-xl px-2 text-xs font-medium"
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
                  className="liquid-input h-10 cursor-pointer rounded-xl px-2 text-xs font-medium"
                >
                  <option value="landscape">COMEX : Paysage</option>
                  <option value="portrait">COMEX : Portrait</option>
                </select>
              </div>
            </div>
          </div>

          {/* Brand Colors & Typography */}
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
                        placeholder="#10B981"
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
                En-tête & bas de page
              </label>
              <div className="liquid-surface space-y-3 rounded-2xl p-4">
                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-sm text-slate-200">Afficher l’en-tête institutionnel</span>
                  <input
                    type="checkbox"
                    checked={localConfig.showHeader}
                    onChange={(e) => setLocalConfig({ ...localConfig, showHeader: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between border-t border-[var(--surface-hairline)] pt-3">
                  <span className="text-sm text-slate-200">Afficher le bas de page et pagination</span>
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
                  className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-xs placeholder:text-slate-400"
                  placeholder="Ex. Document confidentiel — Tous droits réservés"
                />
              </div>
            </div>
          </div>

          {/* Granular PDF Sections Control */}
          <div className="space-y-3 border-t border-[var(--surface-hairline)] pt-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Layers className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" /> Sections incluses dans les exports
            </div>
            <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
              {sectionToggles.map((sec) => (
                <label key={sec.key} className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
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
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
