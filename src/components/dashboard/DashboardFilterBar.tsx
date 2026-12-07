'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  resolveDashboardFilters,
  toDateTimeLocalValue,
  type DashboardListFilters,
  type ParsedDashboardFilters,
} from '@/lib/dashboard-filters';

const FILTER_KEYS = ['ip', 'from', 'to'] as const;

const inputClass =
  'h-8 bg-surface border border-border-strong rounded-md text-[13px] text-text placeholder:text-text-faint [color-scheme:dark]';

function currentFilters(
  searchParams: URLSearchParams,
  initial?: DashboardListFilters | ParsedDashboardFilters | null
) {
  return resolveDashboardFilters({
    hookSearch: searchParams,
    locationSearch: typeof window !== 'undefined' ? window.location.search : undefined,
    initial,
  });
}

export function DashboardFilterBar({
  initialFilters,
}: {
  initialFilters?: DashboardListFilters | ParsedDashboardFilters | null;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const resolved = currentFilters(searchParams, initialFilters);
  const [ip, setIp] = useState(resolved.ip ?? '');
  const [from, setFrom] = useState(toDateTimeLocalValue(resolved.from ?? ''));
  const [to, setTo] = useState(toDateTimeLocalValue(resolved.to ?? ''));

  useEffect(() => {
    const next = currentFilters(searchParams, initialFilters);
    setIp(next.ip ?? '');
    setFrom(toDateTimeLocalValue(next.from ?? ''));
    setTo(toDateTimeLocalValue(next.to ?? ''));
  }, [searchParams, initialFilters?.ip, initialFilters?.from, initialFilters?.to]);

  const hasFilters = Boolean(resolved.ip || resolved.from || resolved.to);

  const replaceParams = (next: { ip?: string; from?: string; to?: string } | null) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const key of FILTER_KEYS) params.delete(key);
    if (next) {
      if (next.ip) params.set('ip', next.ip);
      if (next.from) params.set('from', next.from);
      if (next.to) params.set('to', next.to);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    replaceParams({
      ip: ip.trim() || undefined,
      from: from || undefined,
      to: to || undefined,
    });
  };

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-3"
    >
      <label className="space-y-1">
        <span className="block text-xs text-text-muted">From</span>
        <input
          type="datetime-local"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className={`${inputClass} px-2.5`}
        />
      </label>
      <label className="space-y-1">
        <span className="block text-xs text-text-muted">To</span>
        <input
          type="datetime-local"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className={`${inputClass} px-2.5`}
        />
      </label>
      <label className="space-y-1 w-44">
        <span className="block text-xs text-text-muted">IP</span>
        <Input
          type="text"
          value={ip}
          onChange={(e) => setIp(e.target.value)}
          placeholder="Filter by IP"
          className="font-mono"
        />
      </label>
      <Button type="submit" variant="secondary">
        Apply
      </Button>
      {hasFilters && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setIp('');
            setFrom('');
            setTo('');
            replaceParams(null);
          }}
        >
          Clear
        </Button>
      )}
      <span className="text-xs text-text-faint pb-2">Times in ET</span>
    </form>
  );
}
