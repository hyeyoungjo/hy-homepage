// Sample data for the prototype. Numbers are made up but stable: the same
// period always gives the same numbers, so stepping ‹ › back and forth agrees.
import type { Dashboard, DataSource, RangeKind, Region, Row } from './types';
import { buckets, periods } from './period';

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const PAGES: [string, number][] = [
  ['/', 1], ['/map2video', 0.55], ['/work', 0.42], ['/cv', 0.38], ['/generative-lecture', 0.24],
  ['/collagevis', 0.2], ['/news', 0.16], ['/paper-animation', 0.13], ['/tingletouch', 0.1],
  ['/flowar', 0.08], ['/human-cat-meetup', 0.06], ['/measurer', 0.05],
];
const COUNTRIES: [string, string, number][] = [
  ['KR', 'South Korea', 1], ['US', 'United States', 0.82], ['JP', 'Japan', 0.22], ['DE', 'Germany', 0.15],
  ['GB', 'United Kingdom', 0.13], ['CA', 'Canada', 0.11], ['CN', 'China', 0.09], ['SG', 'Singapore', 0.06],
  ['FR', 'France', 0.05], ['NL', 'Netherlands', 0.05], ['AU', 'Australia', 0.04], ['TW', 'Taiwan', 0.04],
  ['IN', 'India', 0.03], ['CH', 'Switzerland', 0.02], ['SE', 'Sweden', 0.02], ['BR', 'Brazil', 0.01],
];
const REGIONS: [string, string, number][] = [
  ['Seoul', 'South Korea', 1], ['Daejeon', 'South Korea', 0.45], ['California', 'United States', 0.42],
  ['Gyeonggi-do', 'South Korea', 0.36], ['Washington', 'United States', 0.18], ['Tokyo', 'Japan', 0.15],
  ['Massachusetts', 'United States', 0.13], ['New York', 'United States', 0.11], ['Ontario', 'Canada', 0.08],
  ['England', 'United Kingdom', 0.08], ['Bavaria', 'Germany', 0.05], ['Busan', 'South Korea', 0.05],
];
const REFERRERS: [string, number][] = [
  ['Direct', 1], ['Google', 0.62], ['Google Scholar', 0.21], ['LinkedIn', 0.14], ['X', 0.1],
  ['ACM Digital Library', 0.08], ['GitHub', 0.05], ['YouTube', 0.04],
];

function rows(list: [string, number][], total: number, r: () => number, rp: () => number, label = (k: string) => k): Row[] {
  const now = list.map(([k, w]) => Math.round(total * w * (0.6 + r() * 0.5)));
  const prev = list.map(([, w]) => Math.round(total * 0.85 * w * (0.6 + rp() * 0.5)));
  return list
    .map(([k], i) => ({ key: k, label: label(k), now: now[i], prev: prev[i] }))
    .sort((a, b) => b.now - a.now);
}

async function load(range: RangeKind, offset: number): Promise<Dashboard> {
  await new Promise((res) => setTimeout(res, 350)); // feel of a network call
  const { period, previous } = periods(range, offset);
  const demo = new URLSearchParams(location.search).get('demo');
  if (demo === 'error') throw new Error('GoatCounter did not answer. Check your connection and try again.');
  const empty = demo === 'empty';

  const r = rng(period.start.getTime() / 86_400_000);
  const rp = rng(previous.start.getTime() / 86_400_000);
  const perBucket = range === 'month' ? 42 : 1150;
  const days = buckets(range, period);
  const wave = (i: number, rand: () => number, growth: number) =>
    empty ? 0 : Math.round(perBucket * growth * (0.65 + 0.35 * Math.sin(i / 2.3) + rand() * 0.5) * (i % 7 === 5 || i % 7 === 6 ? (range === 'month' ? 0.7 : 1) : 1));
  const series = days.map((start, i) => ({ start, now: wave(i, r, 1.12), prev: wave(i, rp, 1) }));
  // A spike around a talk or paper release makes the chart look like real life.
  if (!empty && series.length > 12) series[12].now = Math.round(series[12].now * 2.6);

  const vNow = series.reduce((s, p) => s + p.now, 0);
  const vPrev = series.reduce((s, p) => s + p.prev, 0);
  const z = empty ? 0 : 1;
  return {
    range,
    period,
    previous,
    visitors: { now: vNow, prev: vPrev },
    series,
    pages: z ? rows(PAGES, vNow * 0.9, r, rp) : [],
    countries: z
      ? rows(COUNTRIES.map(([k, , w]) => [k, w] as [string, number]), vNow * 0.4, r, rp, (k) => COUNTRIES.find((c) => c[0] === k)![1])
      : [],
    referrers: z ? rows(REFERRERS, vNow * 0.6, r, rp) : [],
  };
}

async function regions(range: RangeKind, offset: number): Promise<Region[]> {
  const d = await load(range, offset);
  const r = rng(d.period.start.getTime() / 86_400_000 + 7);
  return REGIONS.map(([label, country, w]) => ({ key: label, label, country, now: Math.round(d.visitors.now * 0.3 * w * (0.7 + r() * 0.4)) }))
    .filter((x) => x.now > 0)
    .sort((a, b) => b.now - a.now);
}

export const mockSource: DataSource = { load, regions };
