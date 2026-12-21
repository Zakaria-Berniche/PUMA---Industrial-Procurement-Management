import React from 'react';
import { useFormContext } from 'react-hook-form';
import { Site, User, WorkflowTemplate } from '../../types';

interface TaskOrganizationProps {
  sites: Site[];
  users: User[];
  workflowTemplates: WorkflowTemplate[];
}

export function TaskOrganization({ sites, users }: TaskOrganizationProps) {
  const { register } = useFormContext();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-blue-500" />
          <h3 className="text-base font-semibold text-slate-50">Responsabilités & lieu</h3>
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Donneur d’ordre</label>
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
            <label className="text-xs font-semibold text-slate-300">Porteur du projet</label>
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
        </div>

        <div className="liquid-surface grid grid-cols-1 gap-5 rounded-2xl p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Site d’exécution</label>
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
            <label className="text-xs font-semibold text-slate-300">Département</label>
            <input
              {...register('department')}
              type="text"
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              placeholder="Ex. Achat, Maintenance…"
            />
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
