import { describe, expect, it } from 'vitest';
import {
  applyFilterOps,
  buildEventFilterPlan,
  buildListQueryString,
  buildSessionFilterPlan,
  eventFilterOps,
  filterRuntimeEvents,
  filterRuntimeSessions,
  isValidFilterIp,
  parseDashboardFilters,
  resolveDashboardFilters,
  flattenSearchParams,
  sessionFilterOps,
  zonedLocalToUtcIso,
} from '@/lib/dashboard-filters';

describe('zonedLocalToUtcIso', () => {
  it('treats naive datetimes as America/Indiana/Indianapolis, including EST in December', () => {
    expect(zonedLocalToUtcIso('2026-12-06T04:00')).toBe('2026-12-06T09:00:00.000Z');
    expect(zonedLocalToUtcIso('2026-12-06T08:00')).toBe('2026-12-06T13:00:00.000Z');
    expect(zonedLocalToUtcIso('2026-12-06T04:38:00')).toBe('2026-12-06T09:38:00.000Z');
  });

  it('uses EDT in summer', () => {
    expect(zonedLocalToUtcIso('2026-07-01T04:00')).toBe('2026-07-01T08:00:00.000Z');
  });

  it('accepts a date-only value as midnight and rejects invalid strings', () => {
    expect(zonedLocalToUtcIso('2026-12-06')).toBe('2026-12-06T05:00:00.000Z');
    expect(zonedLocalToUtcIso('not-a-date')).toBeNull();
    expect(zonedLocalToUtcIso('2026-13-40T99:99')).toBeNull();
  });
});

describe('parseDashboardFilters', () => {
  it('parses ip, from, and to query params into UTC bounds', () => {
    const parsed = parseDashboardFilters(
      new URLSearchParams(
        'ip=193.187.110.175&from=2026-12-06T04:00&to=2026-12-06T08:00'
      )
    );
    expect(parsed).toEqual({
      ip: '193.187.110.175',
      from: '2026-12-06T04:00',
      to: '2026-12-06T08:00',
      fromUtc: '2026-12-06T09:00:00.000Z',
      toUtc: '2026-12-06T13:00:00.000Z',
    });
  });

  it('ignores invalid IPs and unparsable dates', () => {
    const parsed = parseDashboardFilters({
      ip: 'not-an-ip',
      from: 'yesterday',
      to: '',
    });
    expect(parsed).toEqual({
      ip: undefined,
      from: undefined,
      to: undefined,
      fromUtc: undefined,
      toUtc: undefined,
    });
  });

  it('accepts IPv6 addresses', () => {
    expect(isValidFilterIp('::1')).toBe(true);
    expect(parseDashboardFilters({ ip: '2001:db8::1' }).ip).toBe('2001:db8::1');
  });
});

describe('resolveDashboardFilters on load', () => {
  const sessionsUrl =
    'https://agentpot-app.vercel.app/dashboard/sessions?ip=193.187.110.175&from=2026-12-06T04:00&to=2026-12-06T08:00';
  const eventsUrl =
    'https://agentpot-app.vercel.app/dashboard/events?ip=193.187.110.175&from=2026-12-06T04:00&to=2026-12-06T08:00';
  const expected = {
    ip: '193.187.110.175',
    from: '2026-12-06T04:00',
    to: '2026-12-06T08:00',
    fromUtc: '2026-12-06T09:00:00.000Z',
    toUtc: '2026-12-06T13:00:00.000Z',
  };

  it('keeps ip, from, and to from sessions and events dashboard URLs', () => {
    for (const url of [sessionsUrl, eventsUrl]) {
      const parsed = parseDashboardFilters(new URL(url).searchParams);
      expect(parsed).toEqual(expected);
      expect(buildListQueryString(parsed, 50)).toContain('ip=193.187.110.175');
    }
  });

  it('applies ip from the page URL or server searchParams when the hook omits it', () => {
    const hookMissingIp = new URLSearchParams(
      'from=2026-12-06T04:00&to=2026-12-06T08:00'
    );
    const fromLocation = resolveDashboardFilters({
      hookSearch: hookMissingIp,
      locationSearch: new URL(sessionsUrl).search,
    });
    expect(fromLocation).toEqual(expected);

    const fromInitial = resolveDashboardFilters({
      hookSearch: hookMissingIp,
      initial: flattenSearchParams({
        ip: ['193.187.110.175'],
        from: '2026-12-06T04:00',
        to: '2026-12-06T08:00',
      }),
    });
    expect(fromInitial).toEqual(expected);
  });
});

describe('query plans', () => {
  const parsed = parseDashboardFilters({
    ip: '193.187.110.175',
    from: '2026-12-06T04:00',
    to: '2026-12-06T08:00',
  });

  it('builds session overlap filters on ip_address, last_seen, and first_seen', () => {
    const plan = buildSessionFilterPlan(parsed);
    expect(plan).toEqual({
      ipEq: '193.187.110.175',
      lastSeenGte: '2026-12-06T09:00:00.000Z',
      firstSeenLte: '2026-12-06T13:00:00.000Z',
    });
    expect(sessionFilterOps(plan)).toEqual([
      { method: 'eq', column: 'ip_address', value: '193.187.110.175' },
      { method: 'gte', column: 'last_seen', value: '2026-12-06T09:00:00.000Z' },
      { method: 'lte', column: 'first_seen', value: '2026-12-06T13:00:00.000Z' },
    ]);
  });

  it('builds event filters on created_at and a sessions IP join', () => {
    const plan = buildEventFilterPlan(parsed);
    expect(plan).toEqual({
      ipEq: '193.187.110.175',
      joinSessionsForIp: true,
      createdAtGte: '2026-12-06T09:00:00.000Z',
      createdAtLte: '2026-12-06T13:00:00.000Z',
    });
    expect(eventFilterOps(plan)).toEqual([
      { method: 'eq', column: 'sessions.ip_address', value: '193.187.110.175' },
      { method: 'gte', column: 'created_at', value: '2026-12-06T09:00:00.000Z' },
      { method: 'lte', column: 'created_at', value: '2026-12-06T13:00:00.000Z' },
    ]);
  });

  it('applies ops to a query builder after filters and before a later limit', () => {
    const calls: Array<[string, string, string]> = [];
    const query = {
      eq(column: string, value: string) {
        calls.push(['eq', column, value]);
        return this;
      },
      gte(column: string, value: string) {
        calls.push(['gte', column, value]);
        return this;
      },
      lte(column: string, value: string) {
        calls.push(['lte', column, value]);
        return this;
      },
    };
    applyFilterOps(query, eventFilterOps(buildEventFilterPlan(parsed)));
    expect(calls).toEqual([
      ['eq', 'sessions.ip_address', '193.187.110.175'],
      ['gte', 'created_at', '2026-12-06T09:00:00.000Z'],
      ['lte', 'created_at', '2026-12-06T13:00:00.000Z'],
    ]);
  });

  it('omits unused bounds when only some params are set', () => {
    const ipOnly = buildEventFilterPlan(parseDashboardFilters({ ip: '1.2.3.4' }));
    expect(ipOnly).toEqual({
      ipEq: '1.2.3.4',
      joinSessionsForIp: true,
    });
    expect(eventFilterOps(ipOnly)).toEqual([
      { method: 'eq', column: 'sessions.ip_address', value: '1.2.3.4' },
    ]);

    const fromOnly = buildSessionFilterPlan(
      parseDashboardFilters({ from: '2026-12-06T04:00' })
    );
    expect(fromOnly).toEqual({ lastSeenGte: '2026-12-06T09:00:00.000Z' });
  });
});

describe('buildListQueryString', () => {
  it('keeps a linkable query string for the Dec 6 attack window', () => {
    expect(
      buildListQueryString(
        {
          ip: '193.187.110.175',
          from: '2026-12-06T04:00',
          to: '2026-12-06T08:00',
        },
        150
      )
    ).toBe(
      'limit=150&ip=193.187.110.175&from=2026-12-06T04%3A00&to=2026-12-06T08%3A00'
    );
  });
});

describe('runtime list filtering', () => {
  const filters = parseDashboardFilters({
    ip: '193.187.110.175',
    from: '2026-12-06T04:00',
    to: '2026-12-06T08:00',
  });

  it('keeps overlapping sessions, drops test rows, and applies the limit after filtering', () => {
    const sessions = [
      {
        id: 'in-window',
        ip_address: '193.187.110.175',
        first_seen: '2026-12-06T09:38:00.000Z',
        last_seen: '2026-12-06T12:32:00.000Z',
      },
      {
        id: 'wrong-ip',
        ip_address: '1.1.1.1',
        first_seen: '2026-12-06T09:38:00.000Z',
        last_seen: '2026-12-06T12:32:00.000Z',
      },
      {
        id: 'too-early',
        ip_address: '193.187.110.175',
        first_seen: '2026-12-05T01:00:00.000Z',
        last_seen: '2026-12-05T02:00:00.000Z',
      },
      {
        id: 'test-row',
        ip_address: '193.187.110.175',
        first_seen: '2026-12-06T09:38:00.000Z',
        last_seen: '2026-12-06T12:32:00.000Z',
        is_test: true,
      },
    ];
    expect(filterRuntimeSessions(sessions, filters, 50).map((s) => s.id)).toEqual([
      'in-window',
    ]);
    expect(filterRuntimeSessions([...sessions, {
      id: 'also-in-window',
      ip_address: '193.187.110.175',
      first_seen: '2026-12-06T10:00:00.000Z',
      last_seen: '2026-12-06T11:00:00.000Z',
    }], filters, 1)).toHaveLength(1);
  });

  it('filters events by created_at and session IP, then applies the limit', () => {
    const sessions = [
      { id: 'sess-hit', ip_address: '193.187.110.175' },
      { id: 'sess-other', ip_address: '8.8.8.8' },
    ];
    const events = [
      { id: 'hit', session_id: 'sess-hit', created_at: '2026-12-06T09:38:00.000Z' },
      { id: 'late', session_id: 'sess-hit', created_at: '2026-12-06T18:00:00.000Z' },
      { id: 'other-ip', session_id: 'sess-other', created_at: '2026-12-06T09:38:00.000Z' },
      {
        id: 'test',
        session_id: 'sess-hit',
        created_at: '2026-12-06T09:40:00.000Z',
        is_test: true,
      },
    ];
    expect(filterRuntimeEvents(events, sessions, filters, 150).map((e) => e.id)).toEqual([
      'hit',
    ]);
    const many = Array.from({ length: 5 }, (_, i) => ({
      id: `e${i}`,
      session_id: 'sess-hit',
      created_at: `2026-12-06T10:0${i}:00.000Z`,
    }));
    expect(filterRuntimeEvents(many, sessions, filters, 3)).toHaveLength(3);
  });
});
