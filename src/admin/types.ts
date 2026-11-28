// The data the /admin dashboard draws. The mock source and the GoatCounter
// source both return this shape, so the view never knows which one it got.

/** 'month' = the last 30 days, 'year' = the last 12 months. */
export type RangeKind = 'month' | 'year';

export interface Period {
  start: Date; // inclusive
  end: Date; // inclusive
}

/** A count in the selected period and in the period of the same length before it. */
export interface Compared {
  now: number;
  prev: number;
}

export interface Row extends Compared {
  key: string; // path, country code, referrer name
  label: string;
}

export interface Region {
  key: string;
  label: string; // e.g. "Seoul"
  country: string; // e.g. "South Korea"
  now: number;
}

export interface Dashboard {
  range: RangeKind;
  period: Period;
  previous: Period;
  visitors: Compared;
  /** One point per day (month) or per month (year), oldest first. */
  series: { start: Date; now: number; prev: number }[];
  pages: Row[];
  countries: Row[]; // key = ISO alpha-2
  referrers: Row[];
}

export interface DataSource {
  /** offset 0 = the period ending today, -1 = the one before, … */
  load(range: RangeKind, offset: number): Promise<Dashboard>;
  /** Regions of the given countries; loaded only when the Regions tab opens. */
  regions(range: RangeKind, offset: number, countries: Row[]): Promise<Region[]>;
}
