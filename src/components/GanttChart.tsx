import React, { useMemo, useState } from 'react';
import { WorkflowBlock, WorkflowStep } from '../types';
import { format, differenceInDays, startOfDay, addDays, isSameDay } from 'date-fns';

interface GanttChartProps {
  blocks: WorkflowBlock[];
  startDate: string;
  dueDate: string;
}

interface TaskWithOffsets extends WorkflowStep {
  taskStartOffsetInBlock: number;
  taskDuration: number;
}

interface BlockWithOffsets extends Omit<WorkflowBlock, 'tasks'> {
  tasks: WorkflowStep[];
  startOffsetHours: number;
  durationHours: number;
  tasksWithOffsets: TaskWithOffsets[];
}

function snapPercent(value: number): number {
  const clamped = Math.max(0, Math.min(100, value));
  return Math.round(clamped / 5) * 5;
}

export function GanttChart({ blocks, startDate, dueDate }: GanttChartProps) {
  const [nowRefMs] = useState(() => Date.now());
  const today = startOfDay(new Date(nowRefMs));
  const start = startOfDay(new Date(startDate));
  const end = startOfDay(new Date(dueDate));
  const totalDays = Math.max(differenceInDays(end, start) + 1, 14);
  const todayOffsetDays = differenceInDays(today, start);
  const showTodayLine = todayOffsetDays >= 0 && todayOffsetDays < totalDays;
  const todaySnap = snapPercent(((todayOffsetDays + 0.5) / totalDays) * 100);

  const blockData = useMemo(() => {
    const result = (blocks || []).reduce(
      (acc, block) => {
        const blockStart = acc.currentTotalHours;
        const taskResult = block.tasks.reduce(
          (tAcc, task) => {
            const duration = task.slaHours || 24;
            return {
              tasks: [
                ...tAcc.tasks,
                {
                  ...task,
                  taskStartOffsetInBlock: tAcc.totalBlockHours,
                  taskDuration: duration
                }
              ],
              totalBlockHours: tAcc.totalBlockHours + duration
            };
          },
          { tasks: [] as TaskWithOffsets[], totalBlockHours: 0 }
        );

        return {
          blocks: [
            ...acc.blocks,
            {
              ...block,
              startOffsetHours: blockStart,
              durationHours: taskResult.totalBlockHours,
              tasksWithOffsets: taskResult.tasks
            }
          ],
          currentTotalHours: blockStart + taskResult.totalBlockHours
        };
      },
      { blocks: [] as BlockWithOffsets[], currentTotalHours: 0 }
    );

    return result.blocks;
  }, [blocks]);

  const days = Array.from({ length: totalDays }, (_, i) => addDays(start, i));

  return (
    <div className="liquid-glass flex h-full w-full flex-col overflow-hidden rounded-2xl">
      <div className="flex-1 overflow-x-auto custom-scrollbar">
        <div className="min-w-[800px]">
          {/* Header Dates */}
          <div className="sticky top-0 z-20 flex border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] backdrop-blur-xl">
            <div className="w-52 shrink-0 border-r border-[var(--surface-hairline)] p-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Phases opérationnelles
            </div>
            <div className="flex flex-1">
              {days.map((day, i) => {
                const isTodayCell = isSameDay(day, today);
                return (
                  <div
                    key={i}
                    className={`min-w-[30px] flex-1 border-r border-[var(--surface-hairline)] py-2 text-center text-[10px] font-semibold tabular-nums ${
                      isTodayCell
                        ? 'bg-emerald-500/15 text-emerald-700'
                        : day.getDay() === 0 || day.getDay() === 6
                          ? 'bg-[var(--surface-subtle)] text-slate-400 opacity-60'
                          : 'text-slate-300'
                    }`}
                    title={isTodayCell ? "Aujourd'hui" : format(day, 'dd/MM/yyyy')}
                  >
                    {format(day, 'dd')}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Blocks Rows */}
          <div className="divide-y divide-[var(--surface-hairline)]">
            {blockData.map((block) => {
              const leftSnap = snapPercent((block.startOffsetHours / 24 / totalDays) * 100);
              const widthSnap = Math.max(5, snapPercent((block.durationHours / 24 / totalDays) * 100));
              const completionPct =
                block.tasks.length > 0
                  ? Math.round((block.tasks.filter((t) => t.status === 'Validé').length / block.tasks.length) * 100)
                  : 0;

              return (
                <div key={block.id} className="group flex transition-colors hover:bg-[var(--surface-subtle)]">
                  <div className="flex w-52 shrink-0 flex-col justify-center border-r border-[var(--surface-hairline)] p-4">
                    <span className="truncate text-xs font-semibold text-slate-100">{block.title}</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${block.customType ? 'bg-emerald-500' : 'bg-blue-500'}`}
                        aria-hidden="true"
                      />
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {block.customType || block.type} · {block.tasks.length} tâches
                      </span>
                    </div>
                  </div>
                  <div className="relative flex h-16 flex-1 items-center">
                    <div className="pointer-events-none absolute inset-0 flex">
                      {days.map((_, i) => (
                        <div key={i} className="flex-1 border-r border-[var(--surface-hairline)] opacity-45" />
                      ))}
                    </div>

                    {showTodayLine && (
                      <div
                        aria-hidden="true"
                        title="Aujourd'hui"
                        className={`pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-emerald-500/80 left-p-${todaySnap}`}
                      />
                    )}

                    {/* Block Container Bar (CSP-safe percentage classes) */}
                    <div
                      className={`absolute flex h-7 overflow-hidden rounded-xl border border-[var(--surface-hairline-strong)] shadow-sm transition-all left-p-${leftSnap} w-p-${widthSnap}`}
                    >
                      {block.tasksWithOffsets.map((task) => {
                        const taskWidthSnap = Math.max(
                          5,
                          snapPercent((task.taskDuration / (block.durationHours || 1)) * 100)
                        );
                        const statusColor =
                          task.status === 'Validé'
                            ? 'bg-emerald-500'
                            : task.status === 'Bloqué'
                              ? 'bg-red-500'
                              : task.status === 'En attente tiers'
                                ? 'bg-sky-400'
                                : task.status === 'Fait'
                                  ? 'bg-amber-500'
                                  : task.status === 'En traitement'
                                    ? 'bg-blue-600'
                                    : 'bg-slate-400/35';

                        return (
                          <div
                            key={task.id}
                            className={`relative h-full border-r border-white/15 last:border-r-0 ${statusColor} w-p-${taskWidthSnap}`}
                            title={
                              task.status === 'En attente tiers'
                                ? `${task.title} — Attente ${task.waitingThirdParty || 'tiers'} (SLA en pause)`
                                : `${task.title} (${task.status})`
                            }
                          />
                        );
                      })}
                    </div>

                    <div
                      className={`absolute top-12 text-[10px] font-medium text-slate-400 tabular-nums left-p-${leftSnap}`}
                    >
                      {completionPct}% complété
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-4 py-3">
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="text-[11px] font-medium text-slate-300">Validé</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" />
            <span className="text-[11px] font-medium text-slate-300">En cours</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" aria-hidden="true" />
            <span className="text-[11px] font-medium text-slate-300">Attente tiers (Pause SLA)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
            <span className="text-[11px] font-medium text-slate-300">À valider</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />
            <span className="text-[11px] font-medium text-slate-300">Bloqué</span>
          </div>
          {showTodayLine && (
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-0.5 rounded-full bg-emerald-500" aria-hidden="true" />
              <span className="text-[11px] font-medium text-emerald-700">Aujourd’hui</span>
            </div>
          )}
        </div>
        <span className="text-[11px] text-slate-400">Vue chronologique par bloc opérationnel</span>
      </div>
    </div>
  );
}
