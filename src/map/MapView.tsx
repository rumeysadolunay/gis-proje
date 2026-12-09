import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Feature, Geometry } from 'geojson';
import type { District, ScoredDistrict } from '../types';
import { fetchJson, type DistrictFC } from '../data/load';
import { BASEMAPS, LAYERS, classOf, quantileBreaks, type BasemapId, type LayerId, type LayerState } from './layers';
import { CLASS_COLORS } from '../mcda/wlc';
import { DICT, fmt, type Lang } from '../i18n';

interface ImageMeta {
  image: string;
  bounds: [[number, number], [number, number]];
}

export interface FocusRequest {
  id: number;
  nonce: number;
}

interface Props {
  fc: DistrictFC;
  layers: Record<LayerId, LayerState>;
  basemap: BasemapId;
  scored: Map<number, ScoredDistrict> | null;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  focus: FocusRequest | null;
  lang: Lang;
  resetNonce: number;
  onLoading?: (id: LayerId, loading: boolean) => void;
}

const PANES: [string, number][] = [
  ['rasters', 300],
  ['choro', 340],
  ['vectors', 360],
  ['districts', 450],
];

export const ISTANBUL_BOUNDS = L.latLngBounds([40.80, 27.97], [41.59, 29.93]);

export default function MapView(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const base = useRef<L.TileLayer>();
  const overlays = useRef<Partial<Record<LayerId, L.Layer>>>({});
  const pending = useRef<Partial<Record<LayerId, boolean>>>({});
  const choro = useRef<L.GeoJSON>();
  const hit = useRef<L.GeoJSON>();
  const props = useRef(p);
  props.current = p;
  const hoverId = useRef<number | null>(null);

  // ---------- create map once
  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: true, preferCanvas: false, minZoom: 7, maxZoom: 18, zoomSnap: 0.25 });
    m.fitBounds(ISTANBUL_BOUNDS);
    for (const [name, z] of PANES) {
      const pane = m.createPane(name);
      pane.style.zIndex = String(z);
    }
    m.getPane('rasters')!.style.pointerEvents = 'none';
    m.getPane('vectors')!.style.pointerEvents = 'none';
    m.getPane('choro')!.style.pointerEvents = 'none';
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(m);

    choro.current = L.geoJSON(p.fc as never, { pane: 'choro', interactive: false, style: () => ({ stroke: false, fillOpacity: 0 }) }).addTo(m);

    hit.current = L.geoJSON(p.fc as never, {
      pane: 'districts',
      style: () => baseStyle(),
      onEachFeature: (f: Feature<Geometry, District>, layer) => {
        const id = f.properties.district_id;
        layer.bindTooltip(() => tooltipHtml(f.properties), { sticky: true, direction: 'top', opacity: 0.95, className: 'dtip' });
        layer.on('mouseover', () => {
          hoverId.current = id;
          restyleHit();
        });
        layer.on('mouseout', () => {
          hoverId.current = null;
          restyleHit();
        });
        layer.on('click', () => props.current.onSelect(id));
      },
    }).addTo(m);
    map.current = m;
    let first = true;
    const ro = new ResizeObserver(() => {
      m.invalidateSize();
      if (first) {
        first = false;
        m.fitBounds(ISTANBUL_BOUNDS);
      }
    });
    ro.observe(el.current!);
    return () => {
      ro.disconnect();
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function tooltipHtml(d: District): string {
    const { lang, scored } = props.current;
    const t = DICT[lang];
    const s = scored?.get(d.district_id);
    return `<b>${d.district_name}</b>${s ? `<br>${t.prioScore}: ${fmt(lang, s.score, 3)} · ${s.rank}/39` : ''}`;
  }

  function baseStyle(): L.PathOptions {
    const anyFill = Object.entries(props.current.layers).some(([id, s]) => s.on && (id === 'lst' || id === 'ghspop'));
    return { color: anyFill ? '#1f2a24' : '#163D32', weight: 0.9, opacity: 0.75, fill: true, fillColor: '#163D32', fillOpacity: 0 };
  }

  function restyleHit() {
    const { selectedId } = props.current;
    hit.current?.eachLayer((l) => {
      const f = (l as L.Polygon).feature as Feature<Geometry, District>;
      const id = f.properties.district_id;
      const s = baseStyle();
      if (id === hoverId.current) Object.assign(s, { weight: 2, opacity: 1, fillOpacity: 0.08 });
      if (id === selectedId) Object.assign(s, { color: '#0B1F18', weight: 3.2, opacity: 1, fillOpacity: 0.06 });
      (l as L.Path).setStyle(s);
      if (id === selectedId) (l as L.Path).bringToFront();
    });
  }

  // ---------- basemap
  useEffect(() => {
    const m = map.current!;
    if (base.current) m.removeLayer(base.current);
    const b = BASEMAPS[p.basemap];
    base.current = L.tileLayer(b.url, { attribution: b.attribution + ' | ' + DICT[p.lang].credits, maxZoom: b.maxZoom, subdomains: b.subdomains ?? 'abc', crossOrigin: true }).addTo(m);
    base.current.bringToBack();
  }, [p.basemap, p.lang]);

  // ---------- raster + vector overlays
  useEffect(() => {
    const m = map.current!;
    for (const def of LAYERS) {
      if (def.kind !== 'image' && def.kind !== 'vector') continue;
      const st = p.layers[def.id];
      const existing = overlays.current[def.id];
      if (!st.on) {
        if (existing && m.hasLayer(existing)) m.removeLayer(existing);
        continue;
      }
      if (existing) {
        if (!m.hasLayer(existing)) existing.addTo(m);
        setOpacity(existing, st.opacity, def.kind);
        continue;
      }
      if (pending.current[def.id]) continue;
      pending.current[def.id] = true;
      p.onLoading?.(def.id, true);
      const load = async () => {
        if (def.kind === 'image') {
          const meta = await fetchJson<ImageMeta>(def.id === 'lst' ? 'data/lst/lst_overlay.json' : 'data/ghspop.json');
          return L.imageOverlay(meta.image, meta.bounds, {
            pane: 'rasters', opacity: st.opacity, interactive: false,
            className: def.id === 'ghspop' ? 'pixelated' : 'lst-img',
          });
        }
        const data = await fetchJson<object>(def.file!);
        const renderer = L.canvas({ pane: 'vectors', padding: 0.3 });
        return L.geoJSON(data as never, { pane: 'vectors', interactive: false, style: () => ({ ...def.style!, renderer }) } as L.GeoJSONOptions);
      };
      load()
        .then((layer) => {
          overlays.current[def.id] = layer;
          const cur = props.current.layers[def.id];
          if (cur.on) {
            layer.addTo(m);
            setOpacity(layer, cur.opacity, def.kind);
          }
        })
        .catch((e) => console.error(e))
        .finally(() => {
          pending.current[def.id] = false;
          props.current.onLoading?.(def.id, false);
        });
    }
    restyleHit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.layers]);

  function setOpacity(layer: L.Layer, o: number, kind: string) {
    if (kind === 'image') (layer as L.ImageOverlay).setOpacity(o);
    else (layer as L.GeoJSON).setStyle({ opacity: o, fillOpacity: o * 0.75 });
  }

  // ---------- choropleth (district attributes or priority)
  useEffect(() => {
    const active = LAYERS.find((d) => (d.kind === 'choro' || d.kind === 'priority') && p.layers[d.id].on);
    const lyr = choro.current!;
    if (!active || (active.kind === 'priority' && !p.scored)) {
      lyr.setStyle({ stroke: false, fillOpacity: 0 });
      return;
    }
    const o = p.layers[active.id].opacity;
    if (active.kind === 'priority') {
      lyr.setStyle((f) => {
        const s = p.scored!.get((f as Feature<Geometry, District>).properties.district_id)!;
        return { stroke: false, fill: true, fillColor: CLASS_COLORS[s.cls], fillOpacity: o };
      });
    } else {
      const vals = p.fc.features.map((f) => f.properties[active.field!] as number);
      const br = quantileBreaks(vals);
      lyr.setStyle((f) => {
        const v = (f as Feature<Geometry, District>).properties[active.field!] as number;
        return { stroke: false, fill: true, fillColor: active.ramp![classOf(v, br)], fillOpacity: o };
      });
    }
  }, [p.layers, p.scored, p.fc]);

  // ---------- selection / tooltips refresh
  useEffect(() => {
    restyleHit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.selectedId, p.scored, p.lang]);

  // ---------- focus on district
  useEffect(() => {
    if (!p.focus) return;
    hit.current?.eachLayer((l) => {
      const f = (l as L.Polygon).feature as Feature<Geometry, District>;
      if (f.properties.district_id === p.focus!.id) map.current!.flyToBounds((l as L.Polygon).getBounds(), { padding: [40, 40], duration: 0.6 });
    });
  }, [p.focus]);

  useEffect(() => {
    if (p.resetNonce) map.current?.flyToBounds(ISTANBUL_BOUNDS, { duration: 0.5 });
  }, [p.resetNonce]);

  return <div ref={el} className="leaflet-host" />;
}
