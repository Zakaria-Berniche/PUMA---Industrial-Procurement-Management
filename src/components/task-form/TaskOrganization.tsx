import React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useStore } from '../../store/useStore';
import { Site, User, WorkflowTemplate } from '../../types';

interface TaskOrganizationProps {
  sites: Site[];
  users: User[];
  workflowTemplates: WorkflowTemplate[];
}

export function TaskOrganization({ sites, users }: TaskOrganizationProps) {
  const { register, setValue, control } = useFormContext();
  const globalRules = useStore((s) => s.globalRules);
  const observerIds = (useWatch({ control, name: 'observerIds' }) as string[] | undefined) || [];
  const currentDept = (useWatch({ control, name: 'department' }) as string | undefined) || '';

  const departments = React.useMemo(() => {
    const base = globalRules.departments?.length
      ? globalRules.departments
      : ['Achat', 'COMEX', 'Production', 'Maintenance', 'Logistique', 'Qualité', 'HSE', 'Commercial', 'Comptabilité / Finance', 'IT / DSI'];
    return currentDept && !base.includes(currentDept) ? [...base, currentDept] : base;
  }, [globalRules.departments, currentDept]);

  const toggleObserver = (userId: string) => {
    const next = observerIds.includes(userId)
      ? observerIds.filter((id) => id !== userId)
      : [...observerIds, userId];
    setValue('observerIds', next, { shouldDirty: true });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-blue-500" />
          <h3 className="text-base font-semibold text-slate-50">Responsabilités, suppléance & lieu</h3>
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Valideur / Donneur d’ordre</label>
            <select
              {...register('managerId')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              {(users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Responsable principal (Porteur)</label>
            <select
              {...register('assigneeId')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              {(users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-semibold text-slate-300">Suppléant / Valideur de secours (optionnel)</label>
            <select
              {...register('delegateId')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              <option value="">— Aucun suppléant désigné —</option>
              {(users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="liquid-surface space-y-2 rounded-2xl p-5">
          <label className="text-xs font-semibold text-slate-300">
            Observateurs en copie ({observerIds.length})
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(users || []).map((u) => {
              const selected = observerIds.includes(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleObserver(u.id)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-[var(--surface-hairline-strong)] bg-white text-[var(--foreground)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {u.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Site concerné</label>
            <select
              {...register('siteId')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              {(sites || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Centre de coût / Département</label>
            <select
              {...register('department')}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-amber-500" />
          <h3 className="text-base font-semibold text-slate-50">Niveau de priorité</h3>
        </div>

        <div className="liquid-surface rounded-2xl p-5">
          <select
            {...register('priority')}
            className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
          >
            <option value="Faible">Faible (Amélioration)</option>
            <option value="Normale">Normale (Standard)</option>
            <option value="Haute">Haute (Critique métier)</option>
            <option value="Urgent">Urgent (Arrêt usine / Sécurité)</option>
          </select>
        </div>
      </div>
    </div>
  );
}
