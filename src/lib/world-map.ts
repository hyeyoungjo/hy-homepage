// Build-time world map: turns the Natural Earth 110m countries into SVG paths
// keyed by ISO 3166-1 alpha-2 code. Runs in Astro frontmatter only, so no map
// library ships to the browser.
import { geoEqualEarth, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries from 'i18n-iso-countries';
import world from 'world-atlas/countries-110m.json';

export const MAP_WIDTH = 960;
export const MAP_HEIGHT = 440;

// Natural Earth shapes without an ISO numeric code.
const EXTRA_CODES: Record<string, string> = { Kosovo: 'XK' };

export interface CountryShape {
  code: string; // alpha-2, '' when unknown
  name: string;
  d: string;
}

export function worldShapes(): CountryShape[] {
  const topo = world as any;
  const fc = feature(topo, topo.objects.countries) as any;
  // Antarctica takes a lot of room and never has visitors.
  fc.features = fc.features.filter((f: any) => f.id !== '010');
  const projection = geoEqualEarth().fitSize([MAP_WIDTH, MAP_HEIGHT], fc);
  const path = geoPath(projection).digits(1);
  return fc.features.map((f: any) => ({
    code: countries.numericToAlpha2(f.id) ?? EXTRA_CODES[f.properties.name] ?? '',
    name: f.properties.name,
    d: path(f) ?? '',
  }));
}
