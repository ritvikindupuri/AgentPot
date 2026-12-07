'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useLayoutEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  buildListQueryString,
  resolveDashboardFilters,
  type DashboardListFilters,
  type ParsedDashboardFilters,
} from '@/lib/dashboard-filters';
import { HoneypotEvent, Session } from '@/lib/types';

export interface TimelineBucket {
  count: number;
  byType: Record<string, number>;
  bySeverity: Record<string, number>;
}

export interface TelemetryStats {
  totalEvents: number;
  totalSessions: number;
  eventTypeCounts: Record<string, number>;
  agentFamilyCounts: Record<string, number>;
  toolCallCounts: Record<string, number>;
  credentialUses: Record<string, number>;
  canaryStats: Array<{ canary: any; hits: number }>;
  timelineBuckets: Record<string, TimelineBucket | number>;
}

interface DashboardContextType {
  events: HoneypotEvent[];
  sessions: Session[];
  stats: TelemetryStats | null;
  loading: boolean;
  lastPollFailed: boolean;
  selectedSessionId: string | null;
  openSessionDrawer: (sessionId: string) => void;
  closeSessionDrawer: () => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  refresh: () => Promise<void>;
  listFilters: ParsedDashboardFilters;
  syncInitialFilters: (filters: DashboardListFilters | ParsedDashboardFilters | null) => void;
}

const DashboardContext = createContext<DashboardContextType | undefined>(undefined);

export function DashboardDataProvider({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const [initialFilters, setInitialFilters] = useState<DashboardListFilters | ParsedDashboardFilters | null>(null);
  const hookKey = searchParams.toString();
  const listFilters = useMemo(
    () =>
      resolveDashboardFilters({
        hookSearch: searchParams,
        locationSearch: typeof window !== 'undefined' ? window.location.search : undefined,
        initial: initialFilters,
      }),
    [hookKey, searchParams, initialFilters]
  );
  const [events, setEvents] = useState<HoneypotEvent[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [stats, setStats] = useState<TelemetryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastPollFailed, setLastPollFailed] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const openSessionDrawer = useCallback((sessionId: string) => {
    setSelectedSessionId(sessionId);
  }, []);

  const closeSessionDrawer = useCallback(() => {
    setSelectedSessionId(null);
  }, []);

  const syncInitialFilters = useCallback(
    (filters: DashboardListFilters | ParsedDashboardFilters | null) => {
      setInitialFilters(filters);
    },
    []
  );

  const fetchData = useCallback(async () => {
    // If tab is hidden in background, pause polling to save resources
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }

    try {
      const filter = resolveDashboardFilters({
        hookSearch: searchParams,
        locationSearch: typeof window !== 'undefined' ? window.location.search : undefined,
        initial: initialFilters,
      });
      const query = { ip: filter.ip, from: filter.from, to: filter.to };
      const [eventsRes, sessionsRes, statsRes] = await Promise.all([
        fetch(`/api/events?${buildListQueryString(query, 150)}`),
        fetch(`/api/sessions?${buildListQueryString(query, 50)}`),
        fetch('/api/stats'),
      ]);

      if (!eventsRes.ok || !sessionsRes.ok || !statsRes.ok) {
        setLastPollFailed(true);
        return;
      }

      const [eventsData, sessionsData, statsData] = await Promise.all([
        eventsRes.json(),
        sessionsRes.json(),
        statsRes.json(),
      ]);

      setEvents(eventsData);
      setSessions(sessionsData);
      setStats(statsData);
      setLastPollFailed(false);
    } catch {
      setLastPollFailed(true);
    } finally {
      setLoading(false);
    }
  }, [hookKey, searchParams, initialFilters]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchData]);

  return (
    <DashboardContext.Provider
      value={{
        events,
        sessions,
        stats,
        loading,
        lastPollFailed,
        selectedSessionId,
        openSessionDrawer,
        closeSessionDrawer,
        searchTerm,
        setSearchTerm,
        refresh: fetchData,
        listFilters,
        syncInitialFilters,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboardData(): DashboardContextType {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error('useDashboardData must be used within DashboardDataProvider');
  }
  return context;
}

export function DashboardFilterSync({
  filters,
}: {
  filters?: DashboardListFilters | ParsedDashboardFilters | null;
}) {
  const { syncInitialFilters } = useDashboardData();
  useLayoutEffect(() => {
    syncInitialFilters(filters ?? null);
    return () => syncInitialFilters(null);
  }, [filters?.ip, filters?.from, filters?.to, syncInitialFilters]);
  return null;
}
