import React from 'react';
import { Skeleton } from '../ui/Skeleton';

/**
 * Dense 5-column skeleton matching Module 2 Zone B table geometry (zero layout shift).
 */
export function OperationsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="flex flex-1 flex-col divide-y divide-[var(--surface-hairline)] overflow-hidden p-2"
      aria-busy="true"
      aria-label="Chargement des opérations"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-4 px-3 py-3">
          <Skeleton className="h-4 w-4 shrink-0 rounded" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-3/5 max-w-[340px] rounded-md" />
            <Skeleton className="h-2.5 w-2/5 max-w-[220px] rounded-md" />
          </div>
          <Skeleton className="hidden h-6 w-28 shrink-0 rounded-full sm:block" />
          <div className="hidden w-32 shrink-0 items-center gap-2 md:flex">
            <Skeleton className="h-1.5 flex-1 rounded-full" />
            <Skeleton className="h-3 w-8 rounded" />
          </div>
          <Skeleton className="h-6 w-28 shrink-0 rounded-full" />
          <Skeleton className="h-8 w-20 shrink-0 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

/**
 * 2-column XL Modal skeleton for smooth opening/loading transitions.
 */
export function OperationModalSkeleton() {
  return (
    <div
      className="grid flex-1 grid-cols-1 divide-y divide-[var(--surface-hairline)] overflow-hidden lg:grid-cols-12 lg:divide-x lg:divide-y-0"
      aria-busy="true"
      aria-label="Chargement de la fiche opération"
    >
      <div className="space-y-4 p-5 lg:col-span-8">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
      <div className="space-y-4 bg-[var(--surface-subtle)] p-5 lg:col-span-4">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    </div>
  );
}
