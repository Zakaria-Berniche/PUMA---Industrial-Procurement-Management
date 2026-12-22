import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Edit2, Trash2, Plus, Clock, ListChecks, Search, Sliders, Save, CheckCircle2 } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { TaskConfiguration, OperationalUnitType } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';
import { matchesNormalizedSearch, normalizeShortText } from '../../lib/textNormalization';

export interface OperationalUnitsSettingsProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

const CANONICAL_CATEGORIES = [
  'Demande',
  'Approbation',
  'Sourcing',
  'Décision',
  'Contractualisation',
  'Conformité',
  'Logistique',
  'Finance',
  'Clôture'
] as const;

const DEFAULT_NEW_UNIT: Partial<TaskConfiguration> = {
  title: '',
  type: 'Analyse',
  category: 'Demande',
  customType: '',
  defaultSlaHours: 24,
  requireNote: false,
  requirePhoto: false,
  defaultMicroSteps: []
};

export function OperationalUnitsSettings({
  canCreate: canCreateProp,
  canEdit: canEditProp,
  canDelete: canDeleteProp
}: OperationalUnitsSettingsProps = {}) {
  const {
    currentUser,
    hasPermission,
    taskConfigurations,
    inputGovernance,
    addTaskConfiguration,
    updateTaskConfiguration,
    deleteTaskConfiguration,
    showToast
  } = useStore();

  const canCreate = canCreateProp ?? hasPermission(currentUser, 'workflow_settings.create');
  const canEdit = canEditProp ?? hasPermission(currentUser, 'workflow_settings.edit');
  const canDelete = canDeleteProp ?? hasPermission(currentUser, 'workflow_settings.delete');

  const [isEditing, setIsEditing] = useState<string | null>(null);
  const [initialForm, setInitialForm] = useState<Partial<TaskConfiguration>>(DEFAULT_NEW_UNIT);
  const [formData, setFormData] = useState<Partial<TaskConfiguration>>(DEFAULT_NEW_UNIT);
  const [microStepsText, setMicroStepsText] = useState('');
  const [initialMicroStepsText, setInitialMicroStepsText] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [configToDelete, setConfigToDelete] = useState<TaskConfiguration | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const activeConfigs = useMemo(
    () => taskConfigurations.filter((c) => !c.isArchived),
    [taskConfigurations]
  );

  const categories = useMemo(
    () => CANONICAL_CATEGORIES.filter((cat) => activeConfigs.some((c) => c.category === cat) || true),
    [activeConfigs]
  );

  const openCreateModal = () => {
    setInitialForm(DEFAULT_NEW_UNIT);
    setFormData(DEFAULT_NEW_UNIT);
    setMicroStepsText('');
    setInitialMicroStepsText('');
    setIsEditing('new');
  };

  const openEditModal = (config: TaskConfiguration) => {
    const snap = { ...config, defaultMicroSteps: [...(config.defaultMicroSteps || [])] };
    const text = (config.defaultMicroSteps || []).join('\n');
    setInitialForm(snap);
    setFormData(snap);
    setMicroStepsText(text);
    setInitialMicroStepsText(text);
    setIsEditing(config.id);
  };

  const closeModal = () => {
    setIsEditing(null);
    setFormData(DEFAULT_NEW_UNIT);
    setMicroStepsText('');
  };

  const hasUnsavedChanges = useMemo(() => {
    if (!isEditing) return false;
    return (
      JSON.stringify(formData) !== JSON.stringify(initialForm) ||
      microStepsText !== initialMicroStepsText
    );
  }, [isEditing, formData, initialForm, microStepsText, initialMicroStepsText]);

  const parsedMicroSteps = useMemo(
    () =>
      microStepsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [microStepsText]
  );

  const handleSave = async () => {
    const cleanTitle = normalizeShortText(formData.title || '', inputGovernance, {
      stripTrailingPeriod: true,
      filterSpecialChars: false
    }).value;
    if (!cleanTitle || !formData.type) return;
    const cleanCustomType = formData.customType
      ? normalizeShortText(formData.customType, inputGovernance, { stripTrailingPeriod: true }).value || undefined
      : undefined;
    const cleanMicroSteps = parsedMicroSteps
      .map((s) => normalizeShortText(s, inputGovernance, { stripTrailingPeriod: true }).value)
      .filter(Boolean);
    setIsSaving(true);

    if (isEditing === 'new') {
      if (!canCreate) {
        setIsSaving(false);
        return;
      }
      const res = await addTaskConfiguration({
        id: `tc_${Date.now()}`,
        title: cleanTitle,
        category: formData.category || 'Demande',
        type: formData.type as OperationalUnitType,
        customType: cleanCustomType,
        defaultSlaHours: formData.defaultSlaHours || 24,
        requireNote: formData.requireNote || false,
        requirePhoto: formData.requirePhoto || false,
        defaultMicroSteps: cleanMicroSteps
      });
      setIsSaving(false);
      if (!res.ok) {
        showToast({ message: res.error || "Erreur lors de l'ajout", type: 'error' });
        return;
      }
      showToast({ message: `Unité « ${cleanTitle} » ajoutée au référentiel`, type: 'success' });
    } else {
      if (!canEdit) {
        setIsSaving(false);
        return;
      }
      const res = await updateTaskConfiguration({
        ...(formData as TaskConfiguration),
        title: cleanTitle,
        customType: cleanCustomType,
        defaultMicroSteps: cleanMicroSteps
      });
      setIsSaving(false);
      if (!res.ok) {
        showToast({ message: res.error || 'Erreur lors de la mise à jour', type: 'error' });
        return;
      }
      showToast({ message: `Unité « ${cleanTitle} » mise à jour`, type: 'success' });
    }
    closeModal();
  };

  const filteredConfigs = useMemo(() => {
    const q = searchTerm.trim();
    return activeConfigs.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && c.type !== typeFilter) return false;
      if (!q) return true;
      return matchesNormalizedSearch(`${c.title} ${c.category} ${c.type} ${c.customType || ''}`, q);
    });
  }, [activeConfigs, searchTerm, categoryFilter, typeFilter]);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-col justify-between gap-3 border-b border-[var(--surface-hairline)] sm:flex-row sm:items-center">
        <div>
          <CardTitle className="text-base">
            Unités opérationnelles — Référentiel Backbone ({filteredConfigs.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Découpage métier, catégories, types, SLA par défaut (heures), domaines et micro-étapes standards.
          </CardDescription>
        </div>
        {canCreate && (
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Ajouter une unité
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {/* Inline Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="Rechercher par titre, catégorie ou domaine…"
              value={searchTerm}
              aria-label="Rechercher une unité opérationnelle"
              onChange={(e) => setSearchTerm(e.target.value)}
              className="liquid-input h-9 w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
            />
          </div>
          <select
            aria-label="Filtrer par catégorie"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
          >
            <option value="all">Toutes catégories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrer par type métier"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
          >
            <option value="all">Tous types métier</option>
            <option value="Analyse">Analyse</option>
            <option value="Consultation">Consultation</option>
            <option value="Validation">Validation</option>
            <option value="Négociation">Négociation</option>
            <option value="Finance">Finance</option>
            <option value="Administratif">Administratif</option>
            <option value="Logistique">Logistique</option>
            <option value="Contrôle">Contrôle</option>
            <option value="Autre">Autre</option>
          </select>
        </div>

        {/* High-Density Full-Width Table */}
        <div className="overflow-x-auto rounded-2xl border border-[var(--surface-hairline)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Titre de l’unité</th>
                <th className="px-4 py-3">Catégorie</th>
                <th className="px-4 py-3">Type / Domaine</th>
                <th className="px-4 py-3">SLA par défaut</th>
                <th className="px-4 py-3">Contrôles & justificatifs</th>
                {(canEdit || canDelete) && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--surface-hairline)]">
              {filteredConfigs.map((config) => (
                <tr key={config.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                  <td className="px-4 py-3 font-semibold text-slate-50">{config.title}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className="text-[10px]">
                      {config.category}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px]">
                        {config.type}
                      </Badge>
                      {config.customType && (
                        <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                          {config.customType}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-amber-600 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {config.defaultSlaHours}h
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-slate-300 tabular-nums">
                        <ListChecks className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        {config.defaultMicroSteps.length} micro-étape{config.defaultMicroSteps.length > 1 ? 's' : ''}
                      </span>
                      {config.requireNote && <Badge variant="default">Note</Badge>}
                      {config.requirePhoto && <Badge variant="success">Photo</Badge>}
                    </div>
                  </td>
                  {(canEdit || canDelete) && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {canEdit && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Éditer ${config.title}`}
                            onClick={() => openEditModal(config)}
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Éditer
                          </Button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            aria-label={`Supprimer ${config.title}`}
                            title="Supprimer"
                            onClick={() => setConfigToDelete(config)}
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-500/12 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {filteredConfigs.length === 0 && (
                <tr>
                  <td colSpan={canEdit || canDelete ? 6 : 5} className="px-4 py-10 text-center text-xs text-slate-400">
                    Aucune unité opérationnelle trouvée pour ces critères.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>

      {/* XL Full-Screen Edit / Create Modal (w-[95vw] max-w-7xl h-[92vh]) */}
      <Modal
        isOpen={Boolean(isEditing)}
        onClose={closeModal}
        size="full"
        testId="operational-unit-modal"
        hasUnsavedChanges={hasUnsavedChanges}
        preventClose={isSaving}
        headerLeft={
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Sliders className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title={isEditing === 'new' ? 'Nouvelle unité opérationnelle' : `Éditer l’unité — ${formData.title || ''}`}
        subtitle="Réglages des Fonctionnalités & Workflows · Unités opérationnelles"
        headerRight={
          <div className="hidden items-center gap-2 sm:flex">
            {formData.type && <Badge variant="secondary">{formData.type}</Badge>}
            <Badge variant="outline" className="tabular-nums">
              {formData.defaultSlaHours || 0}h SLA
            </Badge>
            <Badge variant="success" className="tabular-nums">
              {parsedMicroSteps.length} micro-étapes
            </Badge>
          </div>
        }
        bodyClassName="p-6"
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={closeModal} disabled={isSaving}>
              Annuler
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSaving || !formData.title?.trim()}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Enregistrer
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Classification, Type & SLA */}
          <div className="liquid-glass space-y-4 rounded-2xl p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Définition & SLA standard
            </h3>

            <div className="space-y-1.5">
              <label htmlFor="unit-title" className="text-xs font-semibold text-slate-300">
                Titre de l’unité opérationnelle
              </label>
              <input
                id="unit-title"
                type="text"
                value={formData.title || ''}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                onBlur={(e) => {
                  const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                  if (res.changed) setFormData((prev) => ({ ...prev, title: res.value }));
                }}
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                placeholder="Ex. Ouverture de Domiciliation Bancaire"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="unit-category" className="text-xs font-semibold text-slate-300">
                Catégorie
              </label>
              <select
                id="unit-category"
                value={formData.category || ''}
                title="Catégorie"
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
              >
                {CANONICAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="unit-type" className="text-xs font-semibold text-slate-300">
                  Type métier
                </label>
                <select
                  id="unit-type"
                  value={formData.type || 'Analyse'}
                  title="Sélectionner le type de tâche"
                  onChange={(e) => setFormData({ ...formData, type: e.target.value as OperationalUnitType })}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
                >
                  <option value="Analyse">Analyse</option>
                  <option value="Consultation">Consultation</option>
                  <option value="Validation">Validation</option>
                  <option value="Négociation">Négociation</option>
                  <option value="Finance">Finance</option>
                  <option value="Administratif">Administratif</option>
                  <option value="Logistique">Logistique</option>
                  <option value="Contrôle">Contrôle</option>
                  <option value="Autre">Autre</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="unit-sla" className="text-xs font-semibold text-slate-300">
                  SLA par défaut (heures)
                </label>
                <input
                  id="unit-sla"
                  type="number"
                  min={0}
                  title="SLA en heures"
                  value={formData.defaultSlaHours || 0}
                  onChange={(e) => setFormData({ ...formData, defaultSlaHours: parseInt(e.target.value, 10) || 0 })}
                  className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="unit-custom-type" className="text-xs font-semibold text-slate-300">
                Domaine / sous-type personnalisé (optionnel)
              </label>
              <input
                id="unit-custom-type"
                type="text"
                value={formData.customType || ''}
                onChange={(e) => setFormData({ ...formData, customType: e.target.value })}
                onBlur={(e) => {
                  const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                  if (res.changed) setFormData((prev) => ({ ...prev, customType: res.value }));
                }}
                placeholder="Ex. QHSE, Douane, Domiciliation, Maintenance préventive…"
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              />
            </div>

            <div className="liquid-surface flex flex-wrap items-center gap-6 rounded-xl px-4 py-3.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={formData.requireNote || false}
                  onChange={(e) => setFormData({ ...formData, requireNote: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
                Exiger une note justificative
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={formData.requirePhoto || false}
                  onChange={(e) => setFormData({ ...formData, requirePhoto: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
                Exiger une photo / pièce jointe
              </label>
            </div>
          </div>

          {/* Right Column: Micro-Steps Editor & Live Checklist Preview */}
          <div className="liquid-glass flex flex-col space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Micro-étapes (checklist standard)
              </h3>
              <span className="text-xs font-semibold text-emerald-600 tabular-nums">
                {parsedMicroSteps.length} point{parsedMicroSteps.length > 1 ? 's' : ''} de contrôle
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="unit-micro-steps" className="text-xs font-medium text-slate-300">
                Saisissez une micro-étape par ligne
              </label>
              <textarea
                id="unit-micro-steps"
                title="Micro-étapes"
                value={microStepsText}
                onChange={(e) => setMicroStepsText(e.target.value)}
                onBlur={(e) => {
                  const lines = e.target.value
                    .split('\n')
                    .map((line) => (line.trim() ? normalizeShortText(line, inputGovernance, { stripTrailingPeriod: true }).value : ''))
                    .filter(Boolean);
                  const next = lines.join('\n');
                  if (next !== e.target.value) setMicroStepsText(next);
                }}
                rows={7}
                className="liquid-input w-full rounded-xl p-3 text-sm placeholder:text-slate-400"
                placeholder={'Vérifier stock disponible\nConsulter les fournisseurs agréés\nValider le cahier des charges'}
              />
            </div>

            <div className="liquid-surface flex-1 space-y-2 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Aperçu opérationnel
              </p>
              {parsedMicroSteps.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune micro-étape configurée pour cette unité.</p>
              ) : (
                <ul className="space-y-1.5">
                  {parsedMicroSteps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-200">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!configToDelete}
        onClose={() => setConfigToDelete(null)}
        onConfirm={async () => {
          if (configToDelete) {
            const res = await deleteTaskConfiguration(configToDelete.id);
            showToast({
              message: res.ok
                ? `Unité « ${configToDelete.title} » supprimée`
                : res.error || 'Échec de la suppression',
              type: res.ok ? 'info' : 'error'
            });
          }
        }}
        title={configToDelete ? `Supprimer l’unité « ${configToDelete.title} » ?` : 'Supprimer cette unité ?'}
        description="Cette étape ne sera plus proposée dans les nouveaux workflows. L’action est journalisée dans l’audit sécurité."
        variant="destructive"
        requireCheckboxLabel="Je confirme la suppression définitive de cette unité opérationnelle."
        confirmLabel="Supprimer définitivement"
      />
    </Card>
  );
}
