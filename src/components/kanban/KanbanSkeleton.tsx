import React from 'react';
import { Skeleton } from '../ui/Skeleton';

/**
 * 5-column shimmer skeleton matching the Module 3 Kanban cockpit geometry (zero layout shift).
 */
export function KanbanBoardSkeleton() {
  return (
    <div
      className="grid h-full min-h-0 w-full grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-5"
      aria-busy="true"
      aria-label="Chargement du plateau Kanban"
    >
      {Array.from({ length: 5 }).map((_, colIdx) => (
        <div key={colIdx} className="kanban-column-surface flex min-h-0 flex-col overflow-hidden rounded-2xl">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--surface-hairline)] px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-2.5 w-2.5 rounded-full" />
              <Skeleton className="h-3.5 w-24 rounded-md" />
            </div>
            <Skeleton className="h-5 w-7 rounded-full" />
          </div>
          <div className="flex-1 space-y-2 overflow-hidden p-2">
            {Array.from({ length: 3 }).map((__, cardIdx) => (
              <div
                key={cardIdx}
                className="space-y-2.5 rounded-xl border border-[var(--surface-hairline)] bg-[var(--card)] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3 w-16 rounded" />
                  <Skeleton className="h-4 w-12 rounded-md" />
                </div>
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-full rounded" />
                  <Skeleton className="h-3.5 w-3/4 rounded" />
                </div>
                <div className="flex items-center gap-2">
                  <Skeleton className="h-1.5 flex-1 rounded-full" />
                  <Skeleton className="h-3 w-7 rounded" />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <Skeleton className="h-4 w-20 rounded-full" />
                  <Skeleton className="h-5 w-5 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
