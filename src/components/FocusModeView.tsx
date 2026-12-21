import { useEffect, useState } from 'react';
import { X, Play, CheckCircle2, AlertTriangle, ChevronRight, Zap, Lock } from 'lucide-react';
import { Objective, ObjectiveStatus, StepStatus } from '../types';
import { useStore } from '../store/useStore';
import { Badge } from './ui/badge';
import { motion } from 'framer-motion';
import { InfoTooltip } from './ui/InfoTooltip';
import { ConfirmDialog } from './ui/ConfirmDialog';
import {
  canTransitionObjectiveStatus,
  isObjectiveLaunched,
  isObjectiveLockedTerminal
} from '../lib/workflowStateMachine';

interface FocusModeViewProps {
  task: Objective;
  onClose: () => void;
}

export function FocusModeView({ task, onClose }: FocusModeViewProps) {
  const { updateObjectiveStatus, updateWorkflowStep } = useStore();
  const [isBlockDialogOpen, setIsBlockDialogOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBlockDialogOpen) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isBlockDialogOpen]);

  const isTerminalLocked = isObjectiveLockedTerminal(task.status);
  const isLaunched = isObjectiveLaunched(task.status);
  const canStart = task.status !== 'En cours' && canTransitionObjectiveStatus(task.status, 'En cours').allowed;
  const canComplete = task.status !== 'Terminé' && canTransitionObjectiveStatus(task.status, 'Terminé').allowed;
  const canBlock = canTransitionObjectiveStatus(task.status, 'Bloqué').allowed;

  const handleStatusChange = async (newStatus: ObjectiveStatus) => {
    const ok = await updateObjectiveStatus(task.id, newStatus);
    if (ok && newStatus === 'Terminé') {
      onClose();
    }
  };

  const progress =
    task.workflow && task.workflow.length > 0
      ? Math.round((task.workflow.filter((s) => s.status === 'Validé').length / task.workflow.length) * 100)
      : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label={`Mode Focus : ${task.title}`}
      className="liquid-canvas fixed inset-0 z-[60] flex flex-col items-center justify-center p-4 sm:p-8"
    >
      <div className="relative z-10 flex h-full w-full max-w-4xl flex-col">
        {/* Top Bar */}
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/14 text-emerald-600 ring-1 ring-emerald-500/25">
              <Zap className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="flex items-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Mode Focus actif
                <InfoTooltip
                  title="Mode Focus"
                  definition="Vue immersive sans distraction dédiée à l'exécution étape par étape d'une seule opération."
                  howTo="Cochez chaque étape terminée, démarrez ou clôturez l'opération directement depuis les boutons du bas."
                  impact="Accélère le traitement terrain et évite les oublis sur les étapes critiques."
                />
              </p>
              <h2 className="font-mono text-xs font-semibold text-slate-300">#{task.id.toUpperCase()}</h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Quitter le mode focus"
            title="Quitter le mode focus (Échap)"
            className="liquid-glass flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:text-slate-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Main Liquid Glass Card */}
        <div className="liquid-glass-strong flex flex-1 flex-col overflow-hidden rounded-3xl p-6 sm:p-10">
          <div className="mb-6">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{task.type}</Badge>
              <Badge
                variant={
                  task.priority === 'Urgent'
                    ? 'destructive'
                    : task.priority === 'Haute'
                      ? 'warning'
                      : 'default'
                }
              >
                {task.priority}
              </Badge>
              {isLaunched && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {isTerminalLocked ? 'Verrouillée' : 'Engagée · sens unique'}
                </Badge>
              )}
            </div>
            <h1 className="mb-2 text-2xl font-bold leading-tight tracking-tight text-slate-50 sm:text-4xl">
              {task.title}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
              {task.description || 'Aucune description détaillée.'}
            </p>
          </div>

          {/* Progress Bar */}
          <div className="mb-8">
            <div className="mb-2.5 flex items-end justify-between">
              <span className="flex items-center text-xs font-semibold uppercase tracking-wider text-slate-400">
                Progression globale
                <InfoTooltip
                  title="Avancement du workflow"
                  definition="Pourcentage d'étapes validées par rapport au total prévu sur cette opération."
                  impact="Permet de situer instantanément la proximité de la clôture."
                />
              </span>
              <span className="text-2xl font-bold text-emerald-600 tabular-nums">{progress}%</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-0.5">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                className="h-full rounded-full bg-emerald-500"
              />
            </div>
          </div>

          {/* Checklist Area */}
          <div className="-mr-2 flex-1 overflow-y-auto pr-2 custom-scrollbar">
            <h3 className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Étapes à réaliser
            </h3>
            <div className="space-y-3">
              {task.workflow &&
                task.workflow.map((step) => {
                  const isDone = step.status === 'Validé';
                  const stepLocked = isDone || isTerminalLocked;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      disabled={stepLocked}
                      title={isDone ? 'Étape validée (verrouillée définitivement)' : undefined}
                      onClick={() => {
                        if (stepLocked) return;
                        updateWorkflowStep(task.id, step.id, {
                          status: 'Validé' as StepStatus,
                          completedAt: new Date().toISOString()
                        });
                      }}
                      className={`group flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-all sm:p-5 ${
                        isDone
                          ? 'cursor-not-allowed border-emerald-500/25 bg-emerald-500/[0.06] opacity-80'
                          : isTerminalLocked
                            ? 'cursor-not-allowed border-[var(--surface-hairline)] bg-[var(--surface-subtle)] opacity-60'
                            : 'cursor-pointer border-[var(--surface-hairline)] bg-[var(--surface-subtle)] hover:border-emerald-500/40'
                      }`}
                    >
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border-2 transition-colors ${
                          isDone
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : 'border-[var(--surface-hairline-strong)] group-hover:border-emerald-500/60'
                        }`}
                      >
                        {isDone && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4
                          className={`text-sm font-semibold sm:text-base ${
                            isDone ? 'text-slate-400 line-through' : 'text-slate-50'
                          }`}
                        >
                          {step.title}
                        </h4>
                        {step.type && (
                          <span
                            className={`text-[11px] font-medium ${
                              step.customType ? 'text-emerald-600' : 'text-slate-400'
                            }`}
                          >
                            {step.customType || step.type}
                          </span>
                        )}
                      </div>
                      {isDone ? (
                        <Lock className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <ChevronRight
                          className="h-5 w-5 shrink-0 text-slate-400 transition-colors group-hover:text-emerald-500"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              {(!task.workflow || task.workflow.length === 0) && (
                <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] p-10 text-center">
                  <p className="text-sm text-slate-400">Aucune étape spécifique définie pour cette opération.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Primary Actions (strictly forward-only) */}
        {!isTerminalLocked && (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {canStart ? (
              <button
                type="button"
                onClick={() => handleStatusChange('En cours')}
                className={`group flex min-h-[64px] cursor-pointer items-center justify-center gap-3 rounded-2xl bg-blue-600 px-6 text-white shadow-lg transition-all hover:bg-blue-500 active:scale-[0.99] ${
                  canBlock ? 'sm:col-span-2' : 'sm:col-span-3'
                }`}
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                <span className="text-base font-semibold sm:text-lg">Démarrer l’opération</span>
              </button>
            ) : canComplete ? (
              <button
                type="button"
                onClick={() => handleStatusChange('Terminé')}
                className={`group flex min-h-[64px] cursor-pointer items-center justify-center gap-3 rounded-2xl bg-emerald-600 px-6 text-white shadow-lg transition-all hover:bg-emerald-500 active:scale-[0.99] ${
                  canBlock ? 'sm:col-span-2' : 'sm:col-span-3'
                }`}
              >
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span className="text-base font-semibold sm:text-lg">Terminer l’opération</span>
              </button>
            ) : null}

            {canBlock && (
              <button
                type="button"
                onClick={() => setIsBlockDialogOpen(true)}
                className="liquid-glass flex min-h-[64px] cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold text-red-600 transition-colors hover:border-red-500/40 hover:bg-red-500/10"
              >
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                <span>Signaler un blocage</span>
              </button>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={isBlockDialogOpen}
        onClose={() => setIsBlockDialogOpen(false)}
        onConfirm={(reason) => {
          if (reason && reason.trim()) {
            handleStatusChange('Bloqué');
          }
        }}
        title="Signaler un blocage"
        description="Décrivez brièvement le problème rencontré pour passer cette opération au statut Bloqué."
        inputLabel="Motif du blocage"
        inputPlaceholder="Ex. Panne équipement, pièce manquante, validation en attente…"
        requireInput
        confirmLabel="Confirmer le blocage"
        variant="destructive"
      />
    </motion.div>
  );
}
