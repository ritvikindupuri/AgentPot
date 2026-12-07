'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { toDateTimeLocalValue } from '@/lib/dashboard-filters';

const FILTER_KEYS = ['ip', 'from', 'to'] as const;

const inputClass =
  'h-8 bg-surface border border-border-strong rounded-md text-[13px] text-text placeholder:text-text-faint [color-scheme:dark]';

export function DashboardFilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [ip, setIp] = useState(searchParams.get('ip') ?? '');
  const [from, setFrom] = useState(toDateTimeLocalValue(searchParams.get('from') ?? ''));
  const [to, setTo] = useState(toDateTimeLocalValue(searchParams.get('to') ?? ''));

  useEffect(() => {
    setIp(searchParams.get('ip') ?? '');
    setFrom(toDateTimeLocalValue(searchParams.get('from') ?? ''));
    setTo(toDateTimeLocalValue(searchParams.get('to') ?? ''));
  }, [searchParams]);

  const hasFilters = FILTER_KEYS.some((key) => searchParams.get(key));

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
