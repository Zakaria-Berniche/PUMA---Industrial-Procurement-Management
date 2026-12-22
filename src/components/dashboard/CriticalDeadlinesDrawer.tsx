import React, { useMemo, useState } from 'react';
import { addHours, format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Lock,
  PauseCircle,
  PlayCircle
} from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { useStore } from '../../store/useStore';
import { evaluateObjectiveSla, formatDurationCompact } from '../../lib/slaUtils';
import { canTransitionObjectiveStatus, isObjectiveLaunched } from '../../lib/workflowStateMachine';
import {
  DOSSIER_FLOW_LABELS,
  getActiveStepSummary,
  resolveDossierCategory
} from './dashboardHelpers';
import type { Objective, WaitingThirdPartyType } from '../../types';

interface CriticalDeadlinesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  critical48hList: Objective[];
  overdueList: Objective[];
  nowMs: number;
  canEdit: boolean;
  onOpenTask: (taskId: string) => void;
  onRequestCloseTask: (objective: Objective) => void;
}

const THIRD_PARTIES: WaitingThirdPartyType[] = ['Banque', 'Douane', 'Fournisseur'];

/**
 * Full-height slide-out drawer for rapid operational handling of < 48h deadlines & overdue dossiers.
 * Every quick non-destructive action provides a 6.5s Undo Toast while strictly preserving forward-only
 * workflow integrity (irreversible closure routes through ConfirmDialog).
 */
export function CriticalDeadlinesDrawer({
  isOpen,
  onClose,
  critical48hList,
  overdueList,
  nowMs,
  canEdit,
  onOpenTask,
  onRequestCloseTask
}: CriticalDeadlinesDrawerProps) {
  const {
    sites,
    users,
    workflowTemplates,
    updateObjective,
    pauseStepForThirdParty,
    resumeStepFromThirdParty,
    showToast
  } = useStore();

  const [activeTab, setActiveTab] = useState<'under48h' | 'overdue'>(() =>
    critical48hList.length > 0 ? 'under48h' : overdueList.length > 0 ? 'overdue' : 'under48h'
  );
  const [pauseMenuId, setPauseMenuId] = useState<string | null>(null);

  const items = useMemo(
    () => (activeTab === 'under48h' ? critical48hList : overdueList),
    [activeTab, critical48hList, overdueList]
  );

  const handleEscalateUrgent = async (obj: Objective) => {
    if (obj.priority === 'Urgent') return;
    const prevPriority = obj.priority;
    const ok = await updateObjective({ ...obj, priority: 'Urgent' });
    if (ok) {
      showToast({
        message: `« ${obj.title} » passé en priorité Urgente`,
        type: 'warning',
        durationMs: 6500,
        undoLabel: 'Annuler',
        onUndo: () => {
          const latest = useStore.getState().objectives.find((o) => o.id === obj.id);
          if (latest) {
            void updateObjective({ ...latest, priority: prevPriority });
          }
        }
      });
    }
  };

  const handleShift24h = async (obj: Objective) => {
    const currentDue = new Date(obj.dueDate);
    if (Number.isNaN(currentDue.getTime())) return;
    const prevDueDate = obj.dueDate;
    const nextDueDate = addHours(currentDue, 24).toISOString();
    const ok = await updateObjective({ ...obj, dueDate: nextDueDate });
    if (ok) {
      showToast({
        message: `Échéance reportée de +24h pour « ${obj.title} »`,
        type: 'info',
        durationMs: 6500,
        undoLabel: 'Annuler',
        onUndo: () => {
          const latest = useStore.getState().objectives.find((o) => o.id === obj.id);
          if (latest) {
            void updateObjective({ ...latest, dueDate: prevDueDate });
          }
        }
      });
    }
  };

  const handlePauseThirdParty = async (obj: Objective, stepId: string, party: WaitingThirdPartyType) => {
    setPauseMenuId(null);
    const ok = await pauseStepForThirdParty(obj.id, stepId, party, 'Pause rapide depuis le cockpit');
    if (ok) {
      showToast({
        message: `SLA mis en pause (${party}) sur « ${obj.title} »`,
        type: 'info',
        durationMs: 6500,
        undoLabel: 'Reprendre',
        onUndo: () => {
          void resumeStepFromThirdParty(obj.id, stepId);
        }
      });
    }
  };

  const handleResumeThirdParty = async (obj: Objective, stepId: string) => {
    const ok = await resumeStepFromThirdParty(obj.id, stepId);
    if (ok) {
      showToast({
        message: `Décompte SLA repris pour « ${obj.title} »`,
        type: 'success',
        durationMs: 5500
      });
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      headerLeft={
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Traitement rapide — Échéances critiques"
      subtitle="Arbitrez les dossiers < 48h et retards SLA sans quitter le cockpit"
      bodyClassName="p-5 space-y-4"
    >
      {/* Tab switcher */}
      <div className="liquid-pill inline-flex items-center rounded-xl p-1" role="tablist" aria-label="Catégorie d'urgence">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'under48h'}
          onClick={() => setActiveTab('under48h')}
          className={`flex min-h-[34px] cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors ${
            activeTab === 'under48h'
              ? 'bg-[var(--surface-glass-strong)] text-amber-700 shadow-xs'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Sous 48h
          <Badge variant={critical48hList.length > 0 ? 'warning' : 'secondary'} className="px-1.5 py-0.5 text-[10px] tabular-nums">
            {critical48hList.length}
          </Badge>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overdue'}
          onClick={() => setActiveTab('overdue')}
          className={`flex min-h-[34px] cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors ${
            activeTab === 'overdue'
              ? 'bg-[var(--surface-glass-strong)] text-red-700 shadow-xs'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          SLA dépassé
          <Badge variant={overdueList.length > 0 ? 'destructive' : 'success'} className="px-1.5 py-0.5 text-[10px] tabular-nums">
            {overdueList.length}
          </Badge>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="liquid-surface flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-slate-50">
            {activeTab === 'under48h'
              ? 'Aucune échéance critique dans les 48 prochaines heures'
              : 'Tous les dossiers sont dans les temps SLA'}
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-400">
            {activeTab === 'under48h'
              ? 'Vos dossiers actifs disposent d’une marge SLA confortable sur cette fenêtre.'
              : 'Aucun dépassement de délai constaté sur votre périmètre filtré.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((obj) => {
            const sla = evaluateObjectiveSla(obj, nowMs);
            const stepSummary = getActiveStepSummary(obj);
            const site = sites.find((s) => s.id === obj.siteId);
            const assignee = users.find((u) => u.id === obj.assigneeId);
            const flow = resolveDossierCategory(obj, workflowTemplates);
            const launched = isObjectiveLaunched(obj.status);
            const canClose = canEdit && canTransitionObjectiveStatus(obj.status, 'Terminé').allowed;
            const activeStep = stepSummary.activeStep;
            const isPaused = activeStep?.status === 'En attente tiers';
            const remainingLabel =
              sla.level === 'red'
                ? sla.label
                : sla.remainingMs > 0
                  ? `${formatDurationCompact(sla.remainingMs)} restant`
                  : format(new Date(obj.dueDate), 'dd MMM HH:mm', { locale: fr });

            return (
              <div
                key={obj.id}
                className="liquid-glass rounded-2xl p-3.5 transition-colors hover:border-[var(--surface-hairline-strong)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-slate-50">{obj.title}</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {DOSSIER_FLOW_LABELS[flow]}
                      </Badge>
                      {launched && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] text-slate-400"
                          title="Flux engagé en sens unique (verrouillé contre tout retour arrière)"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {stepSummary.label}
                      {site ? ` · ${site.name}` : ''}
                      {assignee ? ` · ${assignee.name}` : ''}
                    </p>
                  </div>

                  <Badge
                    variant={sla.level === 'red' ? 'destructive' : sla.level === 'paused' ? 'default' : 'warning'}
                    className="shrink-0 tabular-nums"
                  >
                    {remainingLabel}
                  </Badge>
                </div>

                {/* Rapid operational actions */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEdit && obj.priority !== 'Urgent' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[30px] px-2.5 text-[11px]"
                        onClick={() => handleEscalateUrgent(obj)}
                      >
                        <Flame className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                        Escalader Urgent
                      </Button>
                    )}

                    {canEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[30px] px-2.5 text-[11px]"
                        onClick={() => handleShift24h(obj)}
                      >
                        <CalendarPlus className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                        Reporter +24h
                      </Button>
                    )}

                    {canEdit && activeStep && !isPaused && (
                      <div className="relative">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[30px] px-2.5 text-[11px]"
                          onClick={() => setPauseMenuId((prev) => (prev === obj.id ? null : obj.id))}
                        >
                          <PauseCircle className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                          Pause tiers
                        </Button>
                        {pauseMenuId === obj.id && (
                          <div className="liquid-glass-strong absolute left-0 top-full z-20 mt-1 flex items-center gap-1 rounded-xl p-1 shadow-lg">
                            {THIRD_PARTIES.map((party) => (
                              <button
                                key={party}
                                type="button"
                                onClick={() => handlePauseThirdParty(obj, activeStep.id, party)}
                                className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium text-slate-100 transition-colors hover:bg-blue-500/12 hover:text-blue-700"
                              >
                                {party}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {canEdit && activeStep && isPaused && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[30px] px-2.5 text-[11px]"
                        onClick={() => handleResumeThirdParty(obj, activeStep.id)}
                      >
                        <PlayCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Reprendre SLA
                      </Button>
                    )}

                    {canClose && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-[30px] px-2.5 text-[11px] text-emerald-700 hover:bg-emerald-500/10"
                        onClick={() => onRequestCloseTask(obj)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Clôturer
                      </Button>
                    )}
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    className="min-h-[30px] px-3 text-[11px]"
                    onClick={() => {
                      onClose();
                      onOpenTask(obj.id);
                    }}
                  >
                    Ouvrir
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
