import React from 'react';
import { Skeleton } from '../ui/Skeleton';

/**
 * Fluid shimmer skeleton matching the exact 3-zone 100vh Module 5 Analyses Cockpit geometry:
 * - Zone A: single-line command bar (~52px)
 * - Zone B: 5 compact KPI cards on 1 row
 * - Zone C: 2x2 full-height analytical panels (flex-1 min-h-0)
 */
export function AnalysisSkeleton() {
  return (
    <div
      className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-150"
      aria-busy="true"
      aria-label="Chargement du cockpit Analyses"
    >
      {/* Zone A skeleton (~52px) */}
      <div className="liquid-glass flex h-[52px] shrink-0 items-center justify-between gap-3 rounded-2xl px-3.5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-8 w-32 rounded-xl" />
          <Skeleton className="h-8 w-56 rounded-xl" />
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <Skeleton className="h-8 w-72 rounded-xl" />
          <Skeleton className="h-8 w-32 rounded-xl" />
          <Skeleton className="h-8 w-24 rounded-xl" />
        </div>
      </div>

      {/* Zone B skeleton (5 compact KPI cards) */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="liquid-glass flex h-[84px] flex-col justify-between rounded-2xl px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-6 rounded-lg" />
            </div>
            <div className="flex items-baseline justify-between">
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-4 w-12 rounded-full" />
            </div>
            <Skeleton className="h-2.5 w-28" />
          </div>
        ))}
      </div>

      {/* Zone C skeleton (2x2 balanced analytical grid, flex-1 min-h-0) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-2 lg:grid-rows-2">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="liquid-glass flex min-h-0 flex-col justify-between rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--surface-hairline)] pb-2.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-24 rounded-full" />
            </div>
            <div className="mt-3 flex min-h-0 flex-1 flex-col justify-center gap-2.5">
              <Skeleton className="h-7 w-full rounded-lg" />
              <Skeleton className="h-7 w-11/12 rounded-lg" />
              <Skeleton className="h-7 w-4/5 rounded-lg" />
              <Skeleton className="h-7 w-3/4 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
