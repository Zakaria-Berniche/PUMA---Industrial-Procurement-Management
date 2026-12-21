import React from 'react';
import { useFormContext } from 'react-hook-form';
import { useStore } from '../../store/useStore';
import { InfoTooltip } from '../ui/InfoTooltip';

export function TaskGeneralInfo() {
  const { workflowTemplates } = useStore();
  const {
    register,
    formState: { errors }
  } = useFormContext();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-emerald-500" />
          <h3 className="text-base font-semibold text-slate-50">Définition de la mission</h3>
        </div>

        <div className="liquid-surface space-y-5 rounded-2xl p-5">
          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Procédure métier <span className="ml-1 text-emerald-500">*</span>
              <InfoTooltip
                title="Choix de la procédure"
                definition="Définit le flux d'étapes (workflow) que l'opération suivra automatiquement."
                impact="Garantit que les bons services sont sollicités au bon moment avec les bons délais SLA."
              />
            </label>
            <select
              {...register('objectiveType')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              {workflowTemplates.map((t) => (
                <option key={t.id} value={t.type}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Titre de l’opération <span className="ml-1 text-emerald-500">*</span>
              <InfoTooltip
                title="Titre clair"
                definition="Intitulé court décrivant l'action principale."
                impact="Facilite la recherche et le pilotage rapide depuis le tableau de bord et le Kanban."
              />
            </label>
            <input
              {...register('title')}
              type="text"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              placeholder="Ex. Remplacement pompe ligne 2 — Usine Nord…"
            />
            {errors.title && <p className="text-xs font-medium text-red-500">{errors.title.message as string}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Description détaillée <span className="ml-1 text-emerald-500">*</span>
              <InfoTooltip
                title="Détails techniques"
                definition="Précisez les besoins, références pièces ou contraintes techniques."
                impact="Réduit les allers-retours entre équipes et les erreurs de traitement."
              />
            </label>
            <textarea
              {...register('description')}
              rows={4}
              className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-400"
              placeholder="Décrivez les résultats attendus et les contraintes techniques…"
            />
            {errors.description && <p className="text-xs font-medium text-red-500">{errors.description.message as string}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-blue-500" />
          <h3 className="text-base font-semibold text-slate-50">Chronologie industrielle</h3>
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Date d’ouverture
              <InfoTooltip
                title="Date de lancement"
                definition="Date à laquelle la première étape du workflow démarre."
                impact="Sert de base de calcul pour les indicateurs SLA."
              />
            </label>
            <input
              {...register('startDate')}
              type="date"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label className="flex items-center text-xs font-semibold text-slate-300">
              Échéance impérative
              <InfoTooltip
                title="Échéance finale"
                definition="Date limite pour la clôture totale de l'opération."
                impact="Si dépassée, l'opération passe en « En retard » et déclenche une alerte."
              />
            </label>
            <input
              {...register('dueDate')}
              type="date"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm tabular-nums"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
