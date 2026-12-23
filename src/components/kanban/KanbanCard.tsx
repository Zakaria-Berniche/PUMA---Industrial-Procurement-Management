import React from 'react';
import { Draggable } from '@hello-pangea/dnd';
import { AlertCircle, CheckCircle2, Clock, Lock, PauseCircle, Repeat, ShieldAlert } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { computeOperationProgress, formatOperationSlaDisplay } from '../operations/operationsHelpers';
import { formatRecurrenceSummaryFr } from '../../lib/recurrenceUtils';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../../lib/workflowStateMachine';
import { getKanbanFlowShortMeta, getKanbanThirdPartyTag } from './kanbanHelpers';
import type { Objective, User, WorkflowTemplate } from '../../types';

interface KanbanCardProps {
  objective: Objective;
  index: number;
  assignee?: User;
  workflowTemplates: WorkflowTemplate[];
  canEdit: boolean;
  privacyMode: boolean;
  nowMs: number;
  onSelect: (id: string) => void;
}

export const KanbanCard = React.memo(function KanbanCard({
  objective,
  index,
  assignee,
  workflowTemplates,
  canEdit,
  privacyMode,
  nowMs,
  onSelect
}: KanbanCardProps) {
  const isLaunched = isObjectiveLaunched(objective.status);
  const isTerminal = isObjectiveLockedTerminal(objective.status);
  const flowMeta = getKanbanFlowShortMeta(objective, workflowTemplates);
  const progress = computeOperationProgress(objective);
  const slaDisplay = formatOperationSlaDisplay(objective, nowMs);
  const thirdPartyTag = getKanbanThirdPartyTag(objective, nowMs);
  const refCode = objective.internalReference || `#${objective.id.slice(-6).toUpperCase()}`;
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const leftAccentClass = isTerminal
    ? 'border-l-[3px] border-l-emerald-500/60'
    : slaDisplay.tone === 'red'
      ? 'border-l-[3px] border-l-red-500'
      : slaDisplay.tone === 'blue'
        ? 'border-l-[3px] border-l-blue-500'
        : slaDisplay.tone === 'amber'
          ? 'border-l-[3px] border-l-amber-500'
          : 'border-l-[3px] border-l-emerald-500/40';

  const progressFillClass = isTerminal
    ? 'bg-emerald-500'
    : slaDisplay.tone === 'red'
      ? 'bg-red-500'
      : slaDisplay.tone === 'blue'
        ? 'bg-blue-500'
        : slaDisplay.tone === 'amber'
          ? 'bg-amber-500'
          : 'bg-emerald-500';

  // Keep SLA pill concise & non-redundant when third-party tag is shown right beside it
  const compactSlaLabel = slaDisplay.isPausedThirdParty ? 'En pause' : slaDisplay.label;

  return (
    <Draggable draggableId={objective.id} index={index} isDragDisabled={!canEdit || isTerminal}>
      {(dragProvided, dragSnapshot) => (
        <article
          ref={dragProvided.innerRef}
          {...dragProvided.draggableProps}
          {...dragProvided.dragHandleProps}
          onClick={() => onSelect(objective.id)}
          role="button"
          tabIndex={0}
          aria-label={`${objective.title} — ${flowMeta.label} — ${slaDisplay.label}`}
          onKeyDown={(e) => {
            if (!e.defaultPrevented && (e.key === 'Enter' || ((!canEdit || isTerminal) && e.key === ' '))) {
              e.preventDefault();
              onSelect(objective.id);
            }
          }}
          className={`group rounded-xl border border-[var(--surface-hairline)] bg-[var(--card)] p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[transform,box-shadow,border-color,background-color] duration-150 hover:border-emerald-500/40 hover:shadow-[0_6px_16px_-8px_rgba(15,23,42,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 ${leftAccentClass} ${
            isTerminal ? 'cursor-pointer opacity-85 hover:opacity-100' : canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
          } ${
            dragSnapshot.isDragging || dragSnapshot.isDropAnimating
              ? 'kanban-drag-card liquid-glass-strong ring-2 ring-emerald-500/45 shadow-2xl'
              : ''
          }`}
        >
          {/* Row 1: Reference + Lock cue + Flow Type Badge */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-[10.5px] font-medium text-slate-400 tabular-nums">
                {refCode}
              </span>
              {isLaunched && (
                <span
                  title={
                    isTerminal
                      ? 'Dossier clôturé et verrouillé définitivement'
                      : 'Flux engagé : retour arrière verrouillé'
                  }
                  className="inline-flex shrink-0 text-slate-400/85"
                >
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              )}
              {objective.recurrence?.isActive && (
                <span
                  title={`Automatisée : ${formatRecurrenceSummaryFr(objective.recurrence)}`}
                  className="inline-flex shrink-0 text-emerald-600"
                >
                  <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              )}
            </div>

            <span
              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${flowMeta.className}`}
            >
              {flowMeta.label}
            </span>
          </div>

          {/* Row 2: Short Title (strictly max 2 lines, homogeneous height) */}
          <h3 className="mt-1.5 line-clamp-2 min-h-[2.25rem] text-[12.5px] font-semibold leading-[1.125rem] text-[var(--foreground)] transition-colors group-hover:text-emerald-700">
            {objective.title}
          </h3>

          {/* Row 3: Micro-steps Mini Progress Bar (e.g., 3/7) */}
          <div
            className="mt-2 flex items-center gap-2"
            title={
              progress.totalMicroSteps > 0
                ? `${progress.completedMicroSteps}/${progress.totalMicroSteps} points vérifiés · ${progress.completedSteps}/${progress.totalSteps} étapes`
                : `${progress.completedSteps}/${progress.totalSteps} étapes terminées`
            }
          >
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
              <div className={`h-full rounded-full transition-all duration-200 w-p-${progress.pctStep} ${progressFillClass}`} />
            </div>
            <span className={`shrink-0 font-mono text-[10.5px] font-semibold text-slate-300 tabular-nums ${maskClass}`}>
              {progress.completedCount}/{progress.totalCount}
            </span>
          </div>

          {/* Row 4: High-Legibility SLA Badge + Optional Third-Party Tag + Assignee */}
          <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-[var(--surface-hairline)] pt-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              <span
                title={slaDisplay.tooltip}
                className={`inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-tight tabular-nums ${slaDisplay.badgeClass}`}
              >
                {isTerminal ? (
                  <CheckCircle2 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                ) : slaDisplay.isPausedThirdParty ? (
                  <PauseCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                ) : slaDisplay.tone === 'red' ? (
                  <AlertCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{compactSlaLabel}</span>
              </span>

              {thirdPartyTag && (
                <span
                  title={
                    thirdPartyTag.kind === 'third_party'
                      ? `Attente tiers externe : ${thirdPartyTag.label}`
                      : `Blocage actif : ${thirdPartyTag.label}`
                  }
                  className={`inline-flex max-w-full items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-tight ${
                    thirdPartyTag.kind === 'third_party'
                      ? 'border-blue-500/25 bg-blue-500/10 text-blue-700'
                      : 'border-red-500/25 bg-red-500/10 text-red-700'
                  }`}
                >
                  {thirdPartyTag.kind === 'blocked' && (
                    <ShieldAlert className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{thirdPartyTag.label}</span>
                </span>
              )}
            </div>

            <Avatar
              className="h-5 w-5 shrink-0 border border-[var(--surface-hairline-strong)]"
              title={assignee?.name || 'Non assigné'}
            >
              <AvatarImage src={assignee?.avatar || undefined} />
              <AvatarFallback className="text-[9px] font-semibold">
                {assignee?.name?.charAt(0) || '?'}
              </AvatarFallback>
            </Avatar>
          </div>
        </article>
      )}
    </Draggable>
  );
});
