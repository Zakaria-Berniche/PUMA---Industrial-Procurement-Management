import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Edit2, Trash2, Plus, Clock, ListChecks, Search, Sliders } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { TaskConfiguration, OperationalUnitType } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Drawer } from '../ui/Drawer';

export function OperationalUnitsSettings() {
  const { taskConfigurations, addTaskConfiguration, updateTaskConfiguration, deleteTaskConfiguration, showToast } =
    useStore();
  const [isEditing, setIsEditing] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<TaskConfiguration>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [configToDelete, setConfigToDelete] = useState<TaskConfiguration | null>(null);

  const handleSave = () => {
    if (!formData.title || !formData.type) return;

    if (isEditing === 'new') {
      addTaskConfiguration({
        id: `tc_${Date.now()}`,
        title: formData.title,
        category: formData.category || 'ANALYSE BESOIN',
        type: formData.type as OperationalUnitType,
        customType: formData.customType?.trim() || undefined,
        defaultSlaHours: formData.defaultSlaHours || 24,
        requireNote: formData.requireNote || false,
        requirePhoto: formData.requirePhoto || false,
        defaultMicroSteps: formData.defaultMicroSteps || []
      } as TaskConfiguration);
      showToast({ message: `Unité « ${formData.title} » ajoutée au référentiel`, type: 'success' });
    } else {
      updateTaskConfiguration(formData as TaskConfiguration);
      showToast({ message: `Unité « ${formData.title} » mise à jour`, type: 'success' });
    }
    setIsEditing(null);
    setFormData({});
  };

  const filteredConfigs = taskConfigurations.filter(
    (c) =>
      c.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const groupedConfigs = filteredConfigs.reduce(
    (acc, config) => {
      if (!acc[config.category]) acc[config.category] = [];
      acc[config.category].push(config);
      return acc;
    },
    {} as Record<string, TaskConfiguration[]>
  );

  return (
    <Card>
      <CardHeader className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <CardTitle className="text-lg">Référentiel de tâches (Backbone)</CardTitle>
          <CardDescription>Bibliothèque d’étapes standardisées utilisées dans les workflows.</CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              placeholder="Rechercher une tâche…"
              value={searchTerm}
              title="Rechercher une tâche"
              onChange={(e) => setSearchTerm(e.target.value)}
              className="liquid-input min-h-[38px] w-52 rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
            />
          </div>
          <Button
            size="sm"
            onClick={() => {
              setIsEditing('new');
              setFormData({ type: 'Analyse', category: 'ANALYSE BESOIN', defaultSlaHours: 24, defaultMicroSteps: [] });
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouvelle tâche
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        <div className="space-y-6">
          {Object.entries(groupedConfigs).map(([category, configs]) => (
            <div key={category} className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-[var(--surface-hairline)]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{category}</h3>
                <span className="h-px flex-1 bg-[var(--surface-hairline)]" />
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {configs.map((config) => (
                  <div
                    key={config.id}
                    className="liquid-surface group flex items-start justify-between gap-3 rounded-2xl p-4 transition-colors hover:border-emerald-500/35"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-[10px]">
                          {config.type}
                        </Badge>
                        <h4 className="text-xs font-semibold text-slate-50">{config.title}</h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          SLA <strong className="text-slate-200">{config.defaultSlaHours}h</strong>
                        </span>
                        {config.defaultMicroSteps.length > 0 && (
                          <span className="flex items-center gap-1">
                            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                            <strong className="text-slate-200">{config.defaultMicroSteps.length}</strong> micro-étapes
                          </span>
                        )}
                        {config.requireNote && <Badge variant="default">Note requise</Badge>}
                        {config.requirePhoto && <Badge variant="success">Photo requise</Badge>}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Modifier ${config.title}`}
                        title="Modifier"
                        onClick={() => {
                          setFormData(config);
                          setIsEditing(config.id);
                        }}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-emerald-500/12 hover:text-emerald-600"
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Supprimer ${config.title}`}
                        title="Supprimer"
                        onClick={() => setConfigToDelete(config)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-500/12 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {taskConfigurations.length === 0 && !isEditing && (
            <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-12 text-center text-sm text-slate-400">
              Votre bibliothèque de tâches est vide.
            </div>
          )}
        </div>
      </CardContent>

      {/* Slide-Over Edit/Create Drawer (Task 1) */}
      <Drawer
        isOpen={Boolean(isEditing)}
        onClose={() => {
          setIsEditing(null);
          setFormData({});
        }}
        size="lg"
        headerLeft={
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Sliders className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title={isEditing === 'new' ? 'Nouvelle unité opérationnelle' : 'Modifier l’unité opérationnelle'}
        subtitle="Configurez les délais SLA, justificatifs requis et micro-étapes standards"
        bodyClassName="p-6 space-y-4"
        footer={
          <div className="flex justify-end">
            <Button type="button" size="sm" onClick={handleSave} disabled={!formData.title?.trim()}>
              Enregistrer l’unité
            </Button>
          </div>
        }
      >
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Titre de la tâche</label>
          <input
            type="text"
            value={formData.title || ''}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
            placeholder="Ex. Vérifier demande interne"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Catégorie</label>
          <select
            value={formData.category || ''}
            title="Catégorie"
            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
            className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
          >
            <optgroup label="Catégories Achats Locaux & COMEX">
              <option value="Demande">Demande</option>
              <option value="Approbation">Approbation</option>
              <option value="Sourcing">Sourcing</option>
              <option value="Décision">Décision</option>
              <option value="Contractualisation">Contractualisation</option>
              <option value="Conformité">Conformité</option>
              <option value="Logistique">Logistique</option>
              <option value="Finance">Finance</option>
              <option value="Clôture">Clôture</option>
            </optgroup>
            <optgroup label="Catégories historiques">
              <option value="ANALYSE BESOIN">ANALYSE BESOIN</option>
              <option value="CONSULTATION FOURNISSEURS">CONSULTATION FOURNISSEURS</option>
              <option value="ANALYSE & COMPARAISON">ANALYSE & COMPARAISON</option>
              <option value="NÉGOCIATION">NÉGOCIATION</option>
              <option value="VALIDATION">VALIDATION</option>
              <option value="COMMANDE">COMMANDE</option>
              <option value="SUIVI LIVRAISON">SUIVI LIVRAISON</option>
              <option value="RÉCEPTION">RÉCEPTION</option>
              <option value="CLÔTURE">CLÔTURE</option>
              <option value="GESTION BLOQUAGE">GESTION BLOQUAGE</option>
              <option value="ADMINISTRATIVES">ADMINISTRATIVES</option>
            </optgroup>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Type métier</label>
          <select
            value={formData.type || ''}
            title="Sélectionner le type de tâche"
            onChange={(e) => setFormData({ ...formData, type: e.target.value as OperationalUnitType })}
            className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm"
          >
            <option value="Analyse">Analyse</option>
            <option value="Consultation">Consultation</option>
            <option value="Validation">Validation</option>
            <option value="Négociation">Négociation</option>
            <option value="Administratif">Administratif</option>
            <option value="Logistique">Logistique</option>
            <option value="Contrôle">Contrôle</option>
            <option value="Autre">Autre</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">SLA par défaut (heures)</label>
          <input
            type="number"
            min={0}
            title="SLA en heures"
            value={formData.defaultSlaHours || 0}
            onChange={(e) => setFormData({ ...formData, defaultSlaHours: parseInt(e.target.value, 10) || 0 })}
            className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Domaine / sous-type personnalisé (optionnel)</label>
          <input
            type="text"
            value={formData.customType || ''}
            onChange={(e) => setFormData({ ...formData, customType: e.target.value })}
            placeholder="Ex. QHSE, Douane, Maintenance préventive…"
            className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
            <input
              type="checkbox"
              checked={formData.requireNote || false}
              onChange={(e) => setFormData({ ...formData, requireNote: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            Exiger une note
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
            <input
              type="checkbox"
              checked={formData.requirePhoto || false}
              onChange={(e) => setFormData({ ...formData, requirePhoto: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            Exiger une photo
          </label>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Micro-étapes (une par ligne)</label>
          <textarea
            title="Micro-étapes"
            value={(formData.defaultMicroSteps || []).join('\n')}
            onChange={(e) =>
              setFormData({ ...formData, defaultMicroSteps: e.target.value.split('\n').filter((s) => s.trim()) })
            }
            className="liquid-input min-h-[110px] w-full rounded-xl p-3 text-sm placeholder:text-slate-400"
            placeholder={'Vérifier stock\nDemander devis…'}
          />
        </div>
      </Drawer>

      <ConfirmDialog
        isOpen={!!configToDelete}
        onClose={() => setConfigToDelete(null)}
        onConfirm={() => {
          if (configToDelete) {
            deleteTaskConfiguration(configToDelete.id);
            showToast({ message: `Unité « ${configToDelete.title} » supprimée`, type: 'info' });
          }
        }}
        title={configToDelete ? `Supprimer l’unité « ${configToDelete.title} » ?` : 'Supprimer cette unité ?'}
        description="Cette étape ne sera plus proposée dans les nouveaux workflows générés automatiquement."
        variant="destructive"
        requireCheckboxLabel="Je confirme la suppression définitive de cette unité opérationnelle."
        confirmLabel="Supprimer définitivement"
      />
    </Card>
  );
}
