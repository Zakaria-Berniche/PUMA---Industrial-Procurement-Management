import React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useStore } from '../../store/useStore';
import { User } from '../../types';

interface TaskOrganizationProps {
  users: User[];
}

export function TaskOrganization({ users }: TaskOrganizationProps) {
  const { register, setValue, control } = useFormContext();
  const globalRules = useStore((s) => s.globalRules);
  const observerIds = (useWatch({ control, name: 'observerIds' }) as string[] | undefined) || [];
  const currentDept = (useWatch({ control, name: 'department' }) as string | undefined) || '';

  const departments = React.useMemo(() => {
    const base = globalRules.departments?.length
      ? globalRules.departments
      : [
          'Achat',
          'COMEX',
          'Production',
          'Maintenance',
          'Logistique',
          'Qualité',
          'HSE',
          'Commercial',
          'Comptabilité / Finance',
          'IT / DSI'
        ];
    return currentDept && !base.includes(currentDept) ? [...base, currentDept] : base;
  }, [globalRules.departments, currentDept]);

  const toggleObserver = (userId: string) => {
    const next = observerIds.includes(userId)
      ? observerIds.filter((id) => id !== userId)
      : [...observerIds, userId];
    setValue('observerIds', next, { shouldDirty: true });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="operation-department-select" className="block text-xs font-medium text-slate-300">
            Service
          </label>
          <select
            id="operation-department-select"
            {...register('department')}
            className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
          >
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="operation-start-date" className="block text-xs font-medium text-slate-300">
            Date de début
          </label>
          <input
            id="operation-start-date"
            {...register('startDate')}
            type="date"
            className="liquid-input h-9.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="operation-manager-select" className="block text-xs font-medium text-slate-300">
            Validateur
          </label>
          <select
            id="operation-manager-select"
            {...register('managerId')}
            className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
          >
            {(users || []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="operation-delegate-select" className="block text-xs font-medium text-slate-300">
            Remplaçant (optionnel)
          </label>
          <select
            id="operation-delegate-select"
            {...register('delegateId')}
            className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-3 text-xs text-[var(--foreground)]"
          >
            <option value="">Aucun</option>
            {(users || []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-slate-300">
          Personnes en copie ({observerIds.length})
        </span>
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
    </div>
  );
}
