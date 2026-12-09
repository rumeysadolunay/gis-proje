import type { FeatureCollection, Geometry } from 'geojson';
import type { District } from '../types';

export const NUMERIC_FIELDS: (keyof District)[] = [
  'district_id', 'pop_tuik_2025', 'green_per_capita', 'park_def_pop_tuik', 'park_def_pct',
  'hot_pop_tuik', 'hot_pct_temp', 'vulnerable_pop', 'vulnerable_pop_pct',
  'norm_heat', 'norm_park', 'norm_vuln', 'norm_green',
];

export type DistrictFC = FeatureCollection<Geometry, District>;

const cache = new Map<string, Promise<unknown>>();

export function fetchJson<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(path).then((r) => {
        if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
        return r.json();
      }),
    );
  }
  return cache.get(path) as Promise<T>;
}

/** Loads the district database and validates it. Throws with a list of problems; never fills gaps. */
export async function loadDistricts(): Promise<DistrictFC> {
  const fc = await fetchJson<DistrictFC>('data/districts.geojson');
  const problems: string[] = [];
  if (fc.features.length !== 39) problems.push(`expected 39 districts, found ${fc.features.length}`);
  const ids = new Set<number>();
  for (const f of fc.features) {
    const p = f.properties;
    if (!p.district_name) problems.push(`district ${p.district_id}: missing name`);
    if (ids.has(p.district_id)) problems.push(`duplicate district_id ${p.district_id}`);
    ids.add(p.district_id);
    for (const k of NUMERIC_FIELDS) {
      const v = p[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) problems.push(`${p.district_name}: ${k} missing or not numeric`);
    }
    for (const k of ['norm_heat', 'norm_park', 'norm_vuln', 'norm_green'] as const) {
      if (p[k] < 0 || p[k] > 1) problems.push(`${p.district_name}: ${k} outside 0–1`);
    }
    for (const k of ['park_def_pct', 'hot_pct_temp', 'vulnerable_pop_pct'] as const) {
      if (p[k] < 0 || p[k] > 100.0001) problems.push(`${p.district_name}: ${k} outside 0–100`);
    }
  }
  if (problems.length) throw new Error(problems.join('\n'));
  return fc;
}
