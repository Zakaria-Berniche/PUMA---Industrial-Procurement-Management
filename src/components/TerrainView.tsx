import React, { useState } from 'react';
import { useStore } from '../store/useStore';
import {
  CheckCircle2,
  Clock,
  MessageSquare,
  AlertTriangle,
  ChevronRight,
  Check,
  Lock,
  PauseCircle,
  PlayCircle
} from 'lucide-react';
import { Badge } from './ui/badge';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Objective, WaitingThirdPartyType } from '../types';
import { evaluateObjectiveSla, resolveObjectiveScope } from '../lib/slaUtils';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../lib/workflowStateMachine';

interface TerrainViewProps {
  objectives: Objective[];
  onSelectTask: (id: string) => void;
}

export function TerrainView({ objectives, onSelectTask }: TerrainViewProps) {
  const {
    toggleMicroStep,
    sites,
    workflowTemplates,
    pauseStepForThirdParty,
    resumeStepFromThirdParty
  } = useStore();
  const [nowRefMs] = useState(() => Date.now());
  const [pausePickerTaskId, setPausePickerTaskId] = useState<string | null>(null);

  return (
    <div className="space-y-3 md:hidden">
      {objectives.map((task) => {
        const activeStep = task.workflow?.find(
          (s) =>
            s.status === 'En traitement' ||
            s.status === 'En attente tiers' ||
            s.status === 'Bloqué' ||
            s.status === 'Non démarré'
        );
        const site = sites.find((s) => s.id === task.siteId);
        const scope = resolveObjectiveScope(task, workflowTemplates);
        const slaEval = evaluateObjectiveSla(task, nowRefMs);
        const isLaunched = isObjectiveLaunched(task.status);
        const isTerminal = isObjectiveLockedTerminal(task.status);
        const slaBadgeCls =
          slaEval.level === 'paused'
            ? 'border-blue-500/25 bg-blue-500/12 text-blue-700'
            : slaEval.level === 'red'
              ? 'border-red-500/25 bg-red-500/12 text-red-700'
              : slaEval.level === 'orange'
                ? 'border-amber-500/30 bg-amber-500/14 text-amber-700'
                : slaEval.level === 'green' || slaEval.level === 'completed'
                  ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-700'
                  : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-400';

        return (
          <div
            key={task.id}
            className={`liquid-glass rounded-2xl p-4 transition-colors ${
              task.healthStatus === 'Critique' || slaEval.level === 'red' ? 'border-red-500/35' : ''
            }`}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                  <span
                    className={`inline-flex rounded-md px-1.5 py-0 text-[10px] font-semibold ${
                      scope === 'COMEX'
                        ? 'bg-blue-500/12 text-blue-700'
                        : scope === 'TRANSVERSAL'
                          ? 'bg-amber-500/12 text-amber-700'
                          : 'bg-emerald-500/12 text-emerald-700'
                    }`}
                  >
                    {scope === 'COMEX' ? 'COMEX' : scope === 'TRANSVERSAL' ? 'Transv.' : 'Local'}
                  </span>
                  <span>
                    {task.type}
                    {site ? ` · ${site.name}` : ''}
                  </span>
                  {isLaunched && (
                    <span
                      title={isTerminal ? 'Opération clôturée' : 'Workflow à sens unique'}
                      className="inline-flex items-center text-slate-400"
                    >
                      <Lock className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <h3 className="mt-1 text-base font-semibold text-slate-50">{task.title}</h3>
              </div>
              <Badge variant={task.priority === 'Urgent' ? 'destructive' : task.priority === 'Haute' ? 'warning' : 'secondary'}>
                {task.priority}
              </Badge>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${slaBadgeCls}`}
              >
                {slaEval.level === 'paused' ? (
                  <PauseCircle className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Clock className="h-3 w-3" aria-hidden="true" />
                )}
                {slaEval.label}
              </span>
              <Badge variant="outline" className="text-[10px]">
                {task.status}
              </Badge>
            </div>

            {activeStep && (
              <div className="mb-3 rounded-xl bg-[var(--surface-subtle)] p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">
                    {activeStep.status === 'En attente tiers'
                      ? `En pause · Attente ${activeStep.waitingThirdParty || 'tiers'}`
                      : 'Étape en cours'}
                  </span>
                  {activeStep.status === 'Bloqué' && <AlertTriangle className="h-4 w-4 text-red-500" aria-hidden="true" />}
                  {activeStep.status === 'En attente tiers' && (
                    <PauseCircle className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  )}
                </div>
                <p className="mb-2 text-sm font-medium text-slate-100">{activeStep.title}</p>

                {!isTerminal && (
                  <div className="mb-2.5">
                    {activeStep.status === 'En attente tiers' ? (
                      <button
                        type="button"
                        onClick={() => resumeStepFromThirdParty(task.id, activeStep.id)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white"
                      >
                        <PlayCircle className="h-4 w-4" aria-hidden="true" />
                        Reprendre le SLA
                      </button>
                    ) : pausePickerTaskId === task.id ? (
                      <div className="space-y-1.5 rounded-xl border border-blue-500/25 bg-blue-500/[0.06] p-2.5">
                        <p className="text-[11px] font-semibold text-blue-700">Pause SLA — En attente de :</p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['Banque', 'Douane', 'Fournisseur'] as WaitingThirdPartyType[]).map((party) => (
                            <button
                              key={party}
                              type="button"
                              onClick={() => {
                                pauseStepForThirdParty(task.id, activeStep.id, party);
                                setPausePickerTaskId(null);
                              }}
                              className="min-h-[44px] rounded-lg border border-blue-500/30 bg-[var(--surface-glass-strong)] px-2 text-xs font-semibold text-blue-700"
                            >
                              {party}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPausePickerTaskId(task.id)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 text-xs font-semibold text-blue-700"
                      >
                        <PauseCircle className="h-4 w-4" aria-hidden="true" />
                        Mettre en attente tiers
                      </button>
                    )}
                  </div>
                )}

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
                  {(task.comments?.length || 0) + (task.auditLog?.length || 0)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTask(task.id)}
                className="flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-sm font-medium text-emerald-600 hover:bg-emerald-500/10"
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
