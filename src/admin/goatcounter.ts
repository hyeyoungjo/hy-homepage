// Real data source: the GoatCounter API, called from the browser with the
// token saved on the token screen. API reference: https://www.goatcounter.com/api
import type { Dashboard, DataSource, Period, RangeKind, Region, Row } from './types';
import { buckets, periods } from './period';

const BASE = 'https://hyeyoungjo.goatcounter.com/api/v0';
const GAP_MS = 280; // GoatCounter allows 4 requests per second.

export class TokenRejected extends Error {}

let queue: Promise<unknown> = Promise.resolve();

/** Runs requests one after another, spaced out, and retries once on 429. */
function get<T>(token: string, path: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const run = async (): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      } catch {
        throw new Error('Could not reach GoatCounter. Check your connection and try again.');
      }
      if (res.status === 401 || res.status === 403) throw new TokenRejected('GoatCounter rejected the token.');
      if (res.status === 429 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1100));
        continue;
      }
      if (!res.ok) throw new Error(`GoatCounter answered with an error (${res.status}). Try again in a minute.`);
      await new Promise((r) => setTimeout(r, GAP_MS));
      return res.json() as Promise<T>;
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

/** Start/end as the API wants them: whole hours, never in the future. */
function range(p: Period): { start: string; end: string } {
  const end = new Date(p.end.getFullYear(), p.end.getMonth(), p.end.getDate(), 23);
  const now = new Date();
  now.setMinutes(0, 0, 0);
  return { start: p.start.toISOString(), end: (end > now ? now : end).toISOString() };
}

interface TotalResponse {
  total: number;
  stats: { day: string; daily: number }[];
}
interface HitsResponse {
  hits: { path: string; title: string; count: number; event: boolean }[];
}
interface StatsResponse {
  stats: { id?: string; name: string; count: number }[];
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Daily visitors → one number per bucket (day or month). */
function toSeries(range: RangeKind, p: Period, t: TotalResponse): number[] {
  const byDay = new Map(t.stats.map((s) => [s.day, s.daily]));
  if (range === 'month') return buckets(range, p).map((d) => byDay.get(dayKey(d)) ?? 0);
  return buckets(range, p).map((m) => {
    let sum = 0;
    for (const [day, n] of byDay) if (day.startsWith(dayKey(m).slice(0, 7))) sum += n;
    return sum;
  });
}

function compare<T extends { key: string; label: string; count: number }>(now: T[], prev: T[]): Row[] {
  const before = new Map(prev.map((r) => [r.key, r.count]));
  return now.map((r) => ({ key: r.key, label: r.label, now: r.count, prev: before.get(r.key) ?? 0 }));
}

const refLabel = (name: string) => (!name || name === '(no data)' ? 'Direct' : name);

export function goatcounterSource(token: string): DataSource {
  const cache = new Map<string, Promise<Dashboard>>();

  async function fetchDashboard(kind: RangeKind, offset: number): Promise<Dashboard> {
    const { period, previous } = periods(kind, offset);
    const now = range(period);
    const before = range(previous);
    const [tNow, tPrev] = [
      await get<TotalResponse>(token, '/stats/total', now),
      await get<TotalResponse>(token, '/stats/total', before),
    ];
    const [hNow, hPrev] = [
      await get<HitsResponse>(token, '/stats/hits', { ...now, limit: 50 }),
      await get<HitsResponse>(token, '/stats/hits', { ...before, limit: 100 }),
    ];
    const [rNow, rPrev] = [
      await get<StatsResponse>(token, '/stats/toprefs', { ...now, limit: 30 }),
      await get<StatsResponse>(token, '/stats/toprefs', { ...before, limit: 100 }),
    ];
    const [lNow, lPrev] = [
      await get<StatsResponse>(token, '/stats/locations', { ...now, limit: 100 }),
      await get<StatsResponse>(token, '/stats/locations', { ...before, limit: 100 }),
    ];

    const sNow = toSeries(kind, period, tNow);
    const sPrev = toSeries(kind, previous, tPrev);
    const pages = (h: HitsResponse) =>
      h.hits.filter((x) => !x.event).map((x) => ({ key: x.path, label: x.path, count: x.count }));
    const refs = (s: StatsResponse) => s.stats.map((x) => ({ key: x.name, label: refLabel(x.name), count: x.count }));
    const locs = (s: StatsResponse) =>
      s.stats.map((x) => ({ key: x.id || x.name, label: x.name || 'Unknown', count: x.count }));

    return {
      range: kind,
      period,
      previous,
      visitors: { now: tNow.total, prev: tPrev.total },
      series: sNow.map((n, i) => ({ start: buckets(kind, period)[i], now: n, prev: sPrev[i] ?? 0 })),
      pages: compare(pages(hNow), pages(hPrev)),
      referrers: compare(refs(rNow), refs(rPrev)),
      countries: compare(locs(lNow), locs(lPrev)).filter((r) => r.now > 0),
    };
  }

  return {
    load(kind, offset) {
      const k = `${kind}:${offset}`;
      if (!cache.has(k)) {
        const p = fetchDashboard(kind, offset);
        cache.set(k, p);
        p.catch(() => cache.delete(k));
      }
      return cache.get(k)!;
    },

    async regions(kind, offset, countries) {
      const { period } = periods(kind, offset);
      const r = range(period);
      const out: Region[] = [];
      for (const c of countries.slice(0, 6)) {
        const s = await get<StatsResponse>(token, `/stats/locations/${encodeURIComponent(c.key)}`, { ...r, limit: 20 });
        for (const x of s.stats) {
          if (x.count > 0) out.push({ key: `${c.key}:${x.name}`, label: x.name || 'Unknown region', country: c.label, now: x.count });
        }
      }
      return out.sort((a, b) => b.now - a.now);
    },
  };
}

/** One cheap call to check a token before saving it. */
export async function checkToken(token: string): Promise<void> {
  const end = new Date();
  end.setMinutes(0, 0, 0);
  const start = new Date(end.getTime() - 24 * 3600_000);
  await get(token, '/stats/total', { start: start.toISOString(), end: end.toISOString() });
}
