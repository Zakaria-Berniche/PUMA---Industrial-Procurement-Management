import React from 'react';
import { Skeleton } from '../ui/Skeleton';

/**
 * Fluid shimmer skeleton matching the 100vh Module 4 Calendar Cockpit (Zone B grid).
 */
export function CalendarBoardSkeleton() {
  return (
    <div
      aria-label="Chargement du calendrier des échéances"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="grid shrink-0 grid-cols-7 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-1 py-2">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div key={idx} className="flex justify-center">
            <Skeleton className="h-3.5 w-8 rounded-md" />
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-5 divide-x divide-y divide-[var(--surface-hairline)]">
        {Array.from({ length: 35 }).map((_, idx) => (
          <div key={idx} className="flex flex-col gap-1.5 p-2">
            <Skeleton className="h-5 w-5 rounded-full" />
            {idx % 3 === 0 && <Skeleton className="h-5 w-full rounded-md" />}
            {idx % 5 === 0 && <Skeleton className="h-5 w-4/5 rounded-md" />}
          </div>
        ))}
      </div>
    </div>
  );
}
