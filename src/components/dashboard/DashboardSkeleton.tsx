import React from 'react';
import { Skeleton } from '../ui/Skeleton';

/**
 * Fluid shimmer skeleton matching the exact 3-zone 100vh Horizontal Cockpit geometry
 * (Zone A single-line bar, Zone B 5 compact KPI cards, Zone C 50%/25%/25% multi-column grid).
 */
export function DashboardSkeleton() {
  return (
    <div
      className="flex h-full min-h-0 w-full flex-col gap-2.5 animate-in fade-in duration-200"
      aria-busy="true"
      aria-label="Chargement du cockpit Tableau de bord"
    >
      {/* Zone A skeleton (~52px) */}
      <div className="liquid-glass flex h-[52px] shrink-0 items-center justify-between gap-3 rounded-2xl px-3.5">
        <div className="flex items-center gap-3">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-8 w-56 rounded-xl" />
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Skeleton className="h-9 w-32 rounded-xl" />
          <Skeleton className="h-9 w-36 rounded-xl" />
        </div>
      </div>

      {/* Zone B skeleton (5 compact KPI cards on 1 line) */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="liquid-glass flex h-[88px] flex-col justify-between rounded-2xl px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-6 rounded-lg" />
            </div>
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>

      {/* Zone C skeleton (50% / 25% / 25% flex-1 min-h-0) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
        <div className="liquid-glass flex min-h-0 flex-col rounded-2xl p-3.5 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="space-y-2.5 overflow-hidden">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        </div>

        <div className="liquid-glass flex min-h-0 flex-col gap-4 rounded-2xl p-3.5 lg:col-span-3">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-full rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-full rounded-lg" />
            <Skeleton className="h-7 w-full rounded-lg" />
            <Skeleton className="h-7 w-full rounded-lg" />
          </div>
          <div className="mt-2 space-y-2.5">
            <Skeleton className="h-4 w-32" />
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-6 w-full rounded-lg" />
            ))}
          </div>
        </div>

        <div className="liquid-glass flex min-h-0 flex-col rounded-2xl p-3.5 lg:col-span-3">
          <Skeleton className="mb-3 h-4 w-32" />
          <div className="space-y-2.5 overflow-hidden">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-11 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
