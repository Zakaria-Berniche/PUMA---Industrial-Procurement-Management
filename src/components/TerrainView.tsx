import React from 'react';
import { useStore } from '../store/useStore';
import { CheckCircle2, Clock, MessageSquare, AlertTriangle, ChevronRight, Check } from 'lucide-react';
import { Badge } from './ui/badge';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Objective } from '../types';

interface TerrainViewProps {
  objectives: Objective[];
  onSelectTask: (id: string) => void;
}

export function TerrainView({ objectives, onSelectTask }: TerrainViewProps) {
  const { toggleMicroStep, sites } = useStore();

  return (
    <div className="space-y-3 md:hidden">
      {objectives.map((task) => {
        const activeStep = task.workflow?.find(
          (s) => s.status === 'En traitement' || s.status === 'Bloqué' || s.status === 'Non démarré'
        );
        const site = sites.find((s) => s.id === task.siteId);

        return (
          <div
            key={task.id}
            className={`liquid-glass rounded-2xl p-4 transition-colors ${
              task.healthStatus === 'Critique' ? 'border-red-500/30' : ''
            }`}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-slate-400">
                  {task.type}
                  {site ? ` · ${site.name}` : ''}
                </p>
                <h3 className="mt-0.5 text-base font-semibold text-slate-50">{task.title}</h3>
              </div>
              <Badge variant={task.priority === 'Urgent' ? 'destructive' : task.priority === 'Haute' ? 'warning' : 'secondary'}>
                {task.priority}
              </Badge>
            </div>

            {activeStep && (
              <div className="mb-3 rounded-xl bg-[var(--surface-subtle)] p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">Étape en cours</span>
                  {activeStep.status === 'Bloqué' && <AlertTriangle className="h-4 w-4 text-red-500" aria-hidden="true" />}
                </div>
                <p className="mb-2 text-sm font-medium text-slate-100">{activeStep.title}</p>

                {activeStep.microSteps && activeStep.microSteps.length > 0 && (
                  <div className="space-y-1">
                    {activeStep.microSteps.slice(0, 3).map((ms) => (
                      <button
                        key={ms.id}
                        type="button"
                        onClick={() => toggleMicroStep(task.id, activeStep.id, ms.id)}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-[var(--surface-glass)]"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            ms.isCompleted
                              ? 'border-emerald-500 bg-emerald-500 text-white'
                              : 'border-[var(--surface-hairline-strong)]'
                          }`}
                        >
                          {ms.isCompleted && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        </span>
                        <span className={`text-sm ${ms.isCompleted ? 'text-slate-400 line-through' : 'text-slate-200'}`}>
                          {ms.title}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[var(--surface-hairline)] pt-3">
              <div className="flex items-center gap-4 text-xs text-slate-400 tabular-nums">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {format(new Date(task.dueDate), 'dd MMM', { locale: fr })}
                </span>
                <span className="flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  {task.auditLog?.length || 0}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTask(task.id)}
                className="flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
              >
                Ouvrir
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}

      {objectives.length === 0 && (
        <div className="liquid-glass rounded-2xl px-6 py-12 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500/40" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-200">Aucune opération trouvée</p>
          <p className="mt-1 text-xs text-slate-400">Ajustez vos filtres ou créez une nouvelle opération.</p>
        </div>
      )}
    </div>
  );
}
