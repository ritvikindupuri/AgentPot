import { Suspense } from 'react';
import { flattenSearchParams, parseDashboardFilters } from '@/lib/dashboard-filters';
import { EventsContent } from './EventsContent';

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialFilters = parseDashboardFilters(flattenSearchParams(await searchParams));
  return (
    <Suspense fallback={<div className="text-xs text-text-faint py-8">Loading events…</div>}>
      <EventsContent initialFilters={initialFilters} />
    </Suspense>
  );
}
