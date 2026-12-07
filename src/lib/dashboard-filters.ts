export const DASHBOARD_TIME_ZONE = 'America/Indiana/Indianapolis';

export interface DashboardListFilters {
  ip?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface ParsedDashboardFilters {
  ip?: string;
  from?: string;
  to?: string;
  fromUtc?: string;
  toUtc?: string;
}

export interface FilterOp {
  method: 'eq' | 'gte' | 'lte';
  column: string;
  value: string;
}

export interface SessionFilterPlan {
  ipEq?: string;
  lastSeenGte?: string;
  firstSeenLte?: string;
}

export interface EventFilterPlan {
  ipEq?: string;
  joinSessionsForIp: boolean;
  createdAtGte?: string;
  createdAtLte?: string;
}

const IPV4 =
  /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export function isValidFilterIp(value: string): boolean {
  const ip = value.trim();
  if (!ip) return false;
  if (IPV4.test(ip)) return true;
  if (!ip.includes(':') || /[^0-9a-f:]/i.test(ip)) return false;
  if ((ip.match(/::/g) || []).length > 1) return false;
  const groups = ip.split(':');
  if (groups.length > 8) return false;
  return groups.every((group) => group === '' || /^[0-9a-f]{1,4}$/i.test(group));
}

export function hasDashboardFilters(filters: ParsedDashboardFilters): boolean {
  return Boolean(filters.ip || filters.fromUtc || filters.toUtc);
}

const LOCAL_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

export function normalizeDateTimeParam(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const match = trimmed.match(LOCAL_DATE_TIME);
  if (!match) return undefined;
  const [, year, month, day, hour = '00', minute = '00', second] = match;
  const wall = `${year}-${month}-${day}T${hour}:${minute}`;
  return second ? `${wall}:${second}` : wall;
}

export function toDateTimeLocalValue(value: string): string {
  const normalized = normalizeDateTimeParam(value);
  if (!normalized) return '';
  return normalized.slice(0, 16);
}

interface TzParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function tzParts(date: Date, timeZone: string): TzParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function partsAsUtcMs(parts: TzParts): number {
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
}

export function zonedLocalToUtcIso(
  local: string,
  timeZone: string = DASHBOARD_TIME_ZONE
): string | null {
  const normalized = normalizeDateTimeParam(local);
  if (!normalized) return null;
  const match = normalized.match(LOCAL_DATE_TIME);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? '0');
  const minute = Number(match[5] ?? '0');
  const second = Number(match[6] ?? '0');
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  let utcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 2; i += 1) {
    const shown = partsAsUtcMs(tzParts(new Date(utcMs), timeZone));
    utcMs += Date.UTC(year, month - 1, day, hour, minute, second) - shown;
  }
  const result = new Date(utcMs);
  if (Number.isNaN(result.getTime())) return null;
  return result.toISOString();
}

export type SearchParamsLike =
  | URLSearchParams
  | DashboardListFilters
  | ParsedDashboardFilters
  | Record<string, string | string[] | undefined>;

function firstParam(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

export function flattenSearchParams(input: SearchParamsLike): DashboardListFilters {
  const get = (key: 'ip' | 'from' | 'to'): string => {
    if (input instanceof URLSearchParams) return input.get(key) ?? '';
    return firstParam((input as Record<string, unknown>)[key]);
  };
  return {
    ip: get('ip') || undefined,
    from: get('from') || undefined,
    to: get('to') || undefined,
  };
}

export function parseSearchInput(input: string): URLSearchParams {
  const trimmed = input.trim();
  if (!trimmed) return new URLSearchParams();
  try {
    if (/^[a-z]+:\/\//i.test(trimmed)) return new URL(trimmed).searchParams;
  } catch {
    // Fall through and treat the string as a query.
  }
  return new URLSearchParams(trimmed.startsWith('?') ? trimmed.slice(1) : trimmed);
}

function readParam(input: SearchParamsLike, key: 'ip' | 'from' | 'to'): string {
  return flattenSearchParams(input)[key] ?? '';
}

export function parseDashboardFilters(input: SearchParamsLike): ParsedDashboardFilters {
  const rawIp = readParam(input, 'ip').trim();
  const ip = rawIp && isValidFilterIp(rawIp) ? rawIp : undefined;
  const from = normalizeDateTimeParam(readParam(input, 'from'));
  const to = normalizeDateTimeParam(readParam(input, 'to'));
  const fromUtc = from ? zonedLocalToUtcIso(from) ?? undefined : undefined;
  const toUtc = to ? zonedLocalToUtcIso(to) ?? undefined : undefined;
  return { ip, from, to, fromUtc, toUtc };
}

export function resolveDashboardFilters(sources: {
  hookSearch?: SearchParamsLike | string | null;
  locationSearch?: string | null;
  initial?: SearchParamsLike | null;
}): ParsedDashboardFilters {
  const parseSource = (source?: SearchParamsLike | string | null): ParsedDashboardFilters => {
    if (!source) return {};
    if (typeof source === 'string') return parseDashboardFilters(parseSearchInput(source));
    return parseDashboardFilters(source);
  };

  const fromLocation = parseSource(sources.locationSearch);
  const fromInitial = parseSource(sources.initial);
  const fromHook = parseSource(sources.hookSearch);
  return parseDashboardFilters({
    ip: fromLocation.ip || fromInitial.ip || fromHook.ip,
    from: fromLocation.from || fromInitial.from || fromHook.from,
    to: fromLocation.to || fromInitial.to || fromHook.to,
  });
}

export function buildSessionFilterPlan(
  filters: ParsedDashboardFilters
): SessionFilterPlan {
  const plan: SessionFilterPlan = {};
  if (filters.ip) plan.ipEq = filters.ip;
  if (filters.fromUtc) plan.lastSeenGte = filters.fromUtc;
  if (filters.toUtc) plan.firstSeenLte = filters.toUtc;
  return plan;
}

export function buildEventFilterPlan(
  filters: ParsedDashboardFilters
): EventFilterPlan {
  const plan: EventFilterPlan = { joinSessionsForIp: Boolean(filters.ip) };
  if (filters.ip) plan.ipEq = filters.ip;
  if (filters.fromUtc) plan.createdAtGte = filters.fromUtc;
  if (filters.toUtc) plan.createdAtLte = filters.toUtc;
  return plan;
}

export function sessionFilterOps(plan: SessionFilterPlan): FilterOp[] {
  const ops: FilterOp[] = [];
  if (plan.ipEq) ops.push({ method: 'eq', column: 'ip_address', value: plan.ipEq });
  if (plan.lastSeenGte) {
    ops.push({ method: 'gte', column: 'last_seen', value: plan.lastSeenGte });
  }
  if (plan.firstSeenLte) {
    ops.push({ method: 'lte', column: 'first_seen', value: plan.firstSeenLte });
  }
  return ops;
}

export function eventFilterOps(plan: EventFilterPlan): FilterOp[] {
  const ops: FilterOp[] = [];
  if (plan.ipEq) {
    ops.push({ method: 'eq', column: 'sessions.ip_address', value: plan.ipEq });
  }
  if (plan.createdAtGte) {
    ops.push({ method: 'gte', column: 'created_at', value: plan.createdAtGte });
  }
  if (plan.createdAtLte) {
    ops.push({ method: 'lte', column: 'created_at', value: plan.createdAtLte });
  }
  return ops;
}

export function applyFilterOps<
  T extends {
    eq: (column: string, value: string) => T;
    gte: (column: string, value: string) => T;
    lte: (column: string, value: string) => T;
  },
>(query: T, ops: FilterOp[]): T {
  let next = query;
  for (const op of ops) {
    next = next[op.method](op.column, op.value);
  }
  return next;
}

export function buildListQueryString(
  filters: DashboardListFilters,
  limit: number
): string {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (filters.ip) params.set('ip', filters.ip);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  return params.toString();
}

export function filterRuntimeSessions<
  T extends {
    ip_address: string | null;
    first_seen: string;
    last_seen: string;
    is_test?: boolean;
  },
>(sessions: T[], filters: ParsedDashboardFilters, limit: number): T[] {
  const plan = buildSessionFilterPlan(filters);
  const fromMs = plan.lastSeenGte ? Date.parse(plan.lastSeenGte) : undefined;
  const toMs = plan.firstSeenLte ? Date.parse(plan.firstSeenLte) : undefined;
  return sessions
    .filter((session) => !session.is_test)
    .filter((session) => {
      if (plan.ipEq && session.ip_address !== plan.ipEq) return false;
      if (fromMs !== undefined && Date.parse(session.last_seen) < fromMs) return false;
      if (toMs !== undefined && Date.parse(session.first_seen) > toMs) return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.last_seen) - Date.parse(a.last_seen))
    .slice(0, limit);
}

export function filterRuntimeEvents<
  TEvent extends { session_id: string; created_at: string; is_test?: boolean },
  TSession extends { id: string; ip_address: string | null },
>(
  events: TEvent[],
  sessions: Map<string, TSession> | TSession[],
  filters: ParsedDashboardFilters,
  limit: number
): TEvent[] {
  const plan = buildEventFilterPlan(filters);
  const fromMs = plan.createdAtGte ? Date.parse(plan.createdAtGte) : undefined;
  const toMs = plan.createdAtLte ? Date.parse(plan.createdAtLte) : undefined;
  const sessionList = Array.isArray(sessions) ? sessions : [...sessions.values()];
  const ipSessionIds = plan.ipEq
    ? new Set(
        sessionList
          .filter((session) => session.ip_address === plan.ipEq)
          .map((session) => session.id)
      )
    : null;

  const matched = events
    .filter((event) => !event.is_test)
    .filter((event) => {
      if (ipSessionIds && !ipSessionIds.has(event.session_id)) return false;
      const created = Date.parse(event.created_at);
      if (fromMs !== undefined && created < fromMs) return false;
      if (toMs !== undefined && created > toMs) return false;
      return true;
    });

  if (hasDashboardFilters(filters)) {
    matched.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }
  return matched.slice(0, limit);
}
