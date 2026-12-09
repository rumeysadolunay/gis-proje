import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import type { Feature, Geometry } from 'geojson';
import { CRITERIA, CRITERION_COLOR, type District, type Scenario } from '../types';
import { DICT, criterionLabel, fmt, type Lang } from '../i18n';
import { CLASS_COLORS } from '../mcda/wlc';
import { spearman } from '../mcda/spearman';
import type { DistrictFC } from '../data/load';
import { BASEMAPS, type BasemapId } from '../map/layers';
import { ISTANBUL_BOUNDS } from '../map/MapView';

function CompareMap(p: {
  fc: DistrictFC;
  sc: Scenario;
  basemap: BasemapId;
  register: (m: L.Map) => () => void;
  onPick: (id: number) => void;
  lang: Lang;
}) {
  const el = useRef<HTMLDivElement>(null);
  const geo = useRef<L.GeoJSON>();
  useEffect(() => {
    const m = L.map(el.current!, { zoomSnap: 0.25, minZoom: 7 });
    m.fitBounds(ISTANBUL_BOUNDS);
    const b = BASEMAPS[p.basemap];
    L.tileLayer(b.url, { attribution: b.attribution, subdomains: b.subdomains ?? 'abc', maxZoom: b.maxZoom }).addTo(m);
    L.control.scale({ imperial: false }).addTo(m);
    geo.current = L.geoJSON(p.fc as never, {
      onEachFeature: (f: Feature<Geometry, District>, l) => {
        l.on('click', () => p.onPick(f.properties.district_id));
      },
    }).addTo(m);
    const unreg = p.register(m);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current!);
    return () => {
      ro.disconnect();
      unreg();
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.basemap]);
  useEffect(() => {
    const byId = new Map(p.sc.scored.map((s) => [s.id, s]));
    const t = DICT[p.lang];
    geo.current?.eachLayer((l) => {
      const f = (l as L.Polygon).feature as Feature<Geometry, District>;
      const s = byId.get(f.properties.district_id)!;
      (l as L.Path).setStyle({ color: '#ffffff', weight: 1, fillColor: CLASS_COLORS[s.cls], fillOpacity: 0.85 });
      (l as L.Path).unbindTooltip().bindTooltip(`<b>${s.name}</b><br>${fmt(p.lang, s.score, 3)} · ${s.rank}/39 · ${t.classes[s.cls]}`, { sticky: true });
    });
  }, [p.sc, p.lang, p.basemap]);
  return <div ref={el} className="leaflet-host" />;
}

export default function CompareView(p: {
  lang: Lang;
  fc: DistrictFC;
  scenarios: [Scenario | null, Scenario | null];
  clear: (slot: 0 | 1) => void;
  onPick: (id: number) => void;
}) {
  const t = DICT[p.lang];
  const maps = useRef<L.Map[]>([]);
  const syncing = useRef(false);
  const register = (m: L.Map) => {
    maps.current.push(m);
    const h = () => {
      if (syncing.current) return;
      syncing.current = true;
      for (const o of maps.current) if (o !== m) o.setView(m.getCenter(), m.getZoom(), { animate: false });
      syncing.current = false;
    };
    m.on('move zoom', h);
    return () => {
      m.off('move zoom', h);
      maps.current = maps.current.filter((x) => x !== m);
    };
  };
  const [A, B] = p.scenarios;
  const stats = useMemo(() => {
    if (!A || !B) return null;
    const bA = new Map(A.scored.map((s) => [s.id, s]));
    const bB = new Map(B.scored.map((s) => [s.id, s]));
    const ids = A.scored.map((s) => s.id);
    const rho = spearman(ids.map((i) => bA.get(i)!.score), ids.map((i) => bB.get(i)!.score));
    const topA = new Set(A.scored.slice(0, 10).map((s) => s.id));
    const common = B.scored.slice(0, 10).filter((s) => topA.has(s.id));
    const rows = ids
      .map((i) => ({ id: i, name: bA.get(i)!.name, a: bA.get(i)!, b: bB.get(i)! }))
      .sort((x, y) => x.a.rank - y.a.rank);
    return { rho, common, rows };
  }, [A, B]);

  const title = (s: Scenario | null, k: string) =>
    s ? `${k}: ${s.label}` : `${k}: ${t.scenarioEmpty}`;

  if (!A || !B)
    return (
      <div className="compare">
        <div className="empty big">{t.compareNeed}</div>
        <div className="slots">
          {[A, B].map((s, i) => (
            <div key={i} className="slot">
              {title(s, i ? t.scenarioB : t.scenarioA)}
              {s && <button onClick={() => p.clear(i as 0 | 1)}>{t.clear}</button>}
            </div>
          ))}
        </div>
      </div>
    );

  return (
    <div className="compare">
      <div className="cmp-maps">
        {[A, B].map((s, i) => (
          <div key={i} className="cmp-map">
            <div className="cmp-title">
              <b>{title(s, i ? t.scenarioB : t.scenarioA)}</b>
              <button onClick={() => p.clear(i as 0 | 1)}>{t.clear}</button>
            </div>
            <CompareMap fc={p.fc} sc={s} basemap="light" register={register} onPick={p.onPick} lang={p.lang} />
          </div>
        ))}
        <div className="cmp-legend">
          {[4, 3, 2, 1, 0].map((i) => (
            <span key={i}><i className="sw" style={{ background: CLASS_COLORS[i] }} />{t.classes[i]}</span>
          ))}
        </div>
      </div>
      <div className="cmp-stats">
        <div className="card">
          <div className="card-title">{t.spearmanRho}</div>
          <div className="big-num">{fmt(p.lang, stats!.rho, 3)}</div>
        </div>
        <div className="card">
          <div className="card-title">{t.weightCompare}</div>
          {CRITERIA.map((c) => (
            <div key={c} className="wcmp">
              <span className="lbl">{criterionLabel(t, c)}</span>
              <span className="track"><span style={{ width: `${A.weights[c] * 100}%`, background: CRITERION_COLOR[c] }} /></span>
              <span className="num">A {fmt(p.lang, A.weights[c] * 100, 1)}%</span>
              <span className="track"><span style={{ width: `${B.weights[c] * 100}%`, background: CRITERION_COLOR[c], opacity: 0.6 }} /></span>
              <span className="num">B {fmt(p.lang, B.weights[c] * 100, 1)}%</span>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-title">{t.commonTop10} ({stats!.common.length}/10)</div>
          <div className="chips">
            {stats!.common.map((s) => (
              <button key={s.id} className="chip" onClick={() => p.onPick(s.id)}>{s.name}</button>
            ))}
          </div>
          <div className="two-lists">
            {[A, B].map((s, i) => (
              <ol key={i}>
                <li className="lh">{i ? t.scenarioB : t.scenarioA} — Top 10</li>
                {s.scored.slice(0, 10).map((r) => (
                  <li key={r.id} className={stats!.common.some((c) => c.id === r.id) ? 'common' : ''}>{r.rank}. {r.name}</li>
                ))}
              </ol>
            ))}
          </div>
        </div>
        <div className="card wide">
          <div className="card-title">{t.rankChange} · {t.scoreDiff} <span className="muted">— <span className="flag">●</span> {t.bigChange}</span></div>
          <table className="rtab">
            <thead>
              <tr><th>{t.district}</th><th>A</th><th>B</th><th>{t.rankChange}</th><th>{t.score} A</th><th>{t.score} B</th><th>{t.scoreDiff}</th></tr>
            </thead>
            <tbody>
              {stats!.rows.map((r) => {
                const ch = r.a.rank - r.b.rank;
                return (
                  <tr key={r.id} className={Math.abs(ch) >= 5 ? 'big' : ''} onClick={() => p.onPick(r.id)}>
                    <td className="name">{Math.abs(ch) >= 5 && <span className="flag">● </span>}{r.name}</td>
                    <td className="num">{r.a.rank}</td>
                    <td className="num">{r.b.rank}</td>
                    <td className={`num ${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}`}>{ch > 0 ? `▲ ${ch}` : ch < 0 ? `▼ ${-ch}` : '—'}</td>
                    <td className="num">{fmt(p.lang, r.a.score, 3)}</td>
                    <td className="num">{fmt(p.lang, r.b.score, 3)}</td>
                    <td className="num">{(r.b.score - r.a.score >= 0 ? '+' : '') + fmt(p.lang, r.b.score - r.a.score, 3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
