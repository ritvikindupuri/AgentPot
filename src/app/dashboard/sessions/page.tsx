import { Suspense } from 'react';
import { flattenSearchParams, parseDashboardFilters } from '@/lib/dashboard-filters';
import { SessionsContent } from './SessionsContent';

export default async function SessionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialFilters = parseDashboardFilters(flattenSearchParams(await searchParams));
  return (
    <Suspense fallback={<div className="text-xs text-text-faint py-8">Loading sessions…</div>}>
      <SessionsContent initialFilters={initialFilters} />
    </Suspense>
  );
}
