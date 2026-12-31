'use client';

import { Skeleton } from '@/components/ui/skeleton';

/** Generic rows matching the shape of the app's data tables. */
export function TableSkeleton({ rows = 5, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex gap-4 border-b bg-muted/40 px-4 py-3">
        {Array.from({ length: columns }, (_, i) => <Skeleton key={i} className="h-4 flex-1" />)}
      </div>
      <div className="divide-y">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="flex items-center gap-4 px-4 py-4">
            {Array.from({ length: columns }, (_, col) => <Skeleton key={col} className={`h-4 ${col === 0 ? 'w-1/3' : 'flex-1'}`} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-lg border bg-card p-5 space-y-4">
          <div className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-full" /><Skeleton className="h-5 w-2/3" /></div>
          <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" />
          <div className="flex justify-between"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-8 w-24 rounded-md" /></div>
        </div>
      ))}
    </div>
  );
}

export function ContentSkeleton({ lines = 4 }: { lines?: number }) {
  return (
    <div className="rounded-lg border bg-card p-6 space-y-4">
      <Skeleton className="h-7 w-1/2" />
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={`h-4 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />)}
    </div>
  );
}
