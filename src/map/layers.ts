import type { District } from '../types';
import type { T } from '../i18n';

export type LayerId =
  | 'lst' | 'hotspots' | 'inventory' | 'coverage'
  | 'ghspop' | 'popTotal' | 'vulnPct' | 'heatPct'
  | 'existing' | 'buffers' | 'parkDef' | 'gpc'
  | 'priority';

export type LayerKind = 'image' | 'vector' | 'choro' | 'priority';

export interface LayerDef {
  id: LayerId;
  group: 'env' | 'pop' | 'access' | 'decision';
  kind: LayerKind;
  label: (t: T) => string;
  info?: (t: T) => string;
  opacity: number;
  /** vector file (lazy loaded) */
  file?: string;
  style?: { color: string; fillColor: string; weight: number; fillOpacity: number };
  /** choropleth attribute */
  field?: keyof District;
  ramp?: string[];
  unit?: (t: T) => string;
  decimals?: number;
}

export const LAYERS: LayerDef[] = [
  { id: 'lst', group: 'env', kind: 'image', label: (t) => t.lyrLst, info: (t) => t.info.lst, opacity: 0.85 },
  {
    id: 'hotspots', group: 'env', kind: 'vector', label: (t) => t.lyrHot, info: (t) => t.info.hot, opacity: 0.7,
    file: 'data/hotspots.geojson', style: { color: '#9E2A2A', fillColor: '#C44343', weight: 0.3, fillOpacity: 1 },
  },
  {
    id: 'inventory', group: 'env', kind: 'vector', label: (t) => t.lyrInv, opacity: 0.85,
    file: 'data/green_inventory.geojson', style: { color: '#1E5B3F', fillColor: '#4E9A6B', weight: 0.4, fillOpacity: 1 },
  },
  {
    id: 'coverage', group: 'env', kind: 'vector', label: (t) => t.lyrCov, opacity: 0.8,
    file: 'data/green_coverage.geojson', style: { color: '#163D32', fillColor: '#2F7A50', weight: 0.2, fillOpacity: 1 },
  },
  { id: 'ghspop', group: 'pop', kind: 'image', label: (t) => t.lyrGhs, info: (t) => t.info.ghs, opacity: 0.8 },
  {
    id: 'popTotal', group: 'pop', kind: 'choro', label: (t) => t.lyrPopTotal, info: (t) => t.info.pop, opacity: 0.75,
    field: 'pop_tuik_2025', ramp: ['#EEF3EC', '#C9DBC4', '#A8C3A0', '#5E8F6E', '#163D32'], unit: (t) => t.people, decimals: 0,
  },
  {
    id: 'vulnPct', group: 'pop', kind: 'choro', label: (t) => t.lyrVulnPct, info: (t) => t.info.vuln, opacity: 0.75,
    field: 'vulnerable_pop_pct', ramp: ['#F1EEF7', '#D6CDE8', '#B5A5D3', '#8D78B7', '#5E4890'], unit: () => '%', decimals: 1,
  },
  {
    id: 'heatPct', group: 'pop', kind: 'choro', label: (t) => t.lyrHeatPct, info: (t) => t.info.heat, opacity: 0.75,
    field: 'hot_pct_temp', ramp: ['#FBECEC', '#F1C0BF', '#E08B8A', '#C44343', '#8A2121'], unit: () => '%', decimals: 1,
  },
  {
    id: 'existing', group: 'access', kind: 'vector', label: (t) => t.lyrExisting, opacity: 0.85,
    file: 'data/green_inventory.geojson', style: { color: '#1E5B3F', fillColor: '#6FB08A', weight: 0.4, fillOpacity: 1 },
  },
  {
    id: 'buffers', group: 'access', kind: 'vector', label: (t) => t.lyrBuffer, info: (t) => t.info.park, opacity: 0.45,
    file: 'data/buffers.geojson', style: { color: '#2B6CB0', fillColor: '#63A4E0', weight: 0.6, fillOpacity: 1 },
  },
  {
    id: 'parkDef', group: 'access', kind: 'choro', label: (t) => t.lyrParkDef, info: (t) => t.info.park, opacity: 0.75,
    field: 'park_def_pct', ramp: ['#FDF1E4', '#F8D5AF', '#F0B57C', '#E89B50', '#B4661F'], unit: () => '%', decimals: 1,
  },
  {
    id: 'gpc', group: 'access', kind: 'choro', label: (t) => t.lyrGpc, info: (t) => t.info.gpc, opacity: 0.75,
    field: 'green_per_capita', ramp: ['#F2F7EF', '#CFE3C7', '#A8C3A0', '#5E9A6E', '#1F5A3C'], unit: (t) => t.m2pp, decimals: 2,
  },
  { id: 'priority', group: 'decision', kind: 'priority', label: (t) => t.lyrPriority, info: (t) => t.info.mcda, opacity: 0.8 },
];

export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l])) as Record<LayerId, LayerDef>;

export interface LayerState {
  on: boolean;
  opacity: number;
}

export function initialLayerState(): Record<LayerId, LayerState> {
  const s = {} as Record<LayerId, LayerState>;
  for (const l of LAYERS) s[l.id] = { on: l.id === 'lst', opacity: l.opacity };
  return s;
}

/** Quantile class breaks (5 classes) for a district attribute — display classification only. */
export function quantileBreaks(values: number[], k = 5): number[] {
  const v = [...values].sort((a, b) => a - b);
  const br = [v[0]];
  for (let i = 1; i < k; i++) {
    const pos = (v.length - 1) * (i / k);
    const lo = Math.floor(pos);
    br.push(v[lo] + (v[Math.ceil(pos)] - v[lo]) * (pos - lo));
  }
  br.push(v[v.length - 1]);
  return br;
}

export function classOf(v: number, breaks: number[]): number {
  for (let i = breaks.length - 2; i >= 1; i--) if (v >= breaks[i]) return i;
  return 0;
}

export type BasemapId = 'light' | 'osm' | 'dark' | 'sat';
export const BASEMAPS: Record<BasemapId, { url: string; attribution: string; maxZoom: number; subdomains?: string }> = {
  light: {
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 19, subdomains: 'abcd',
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 19, subdomains: 'abcd',
  },
  sat: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    maxZoom: 19,
  },
};
