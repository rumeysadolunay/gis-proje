import type { DistrictFC } from '../data/load';
import { DICT, fmt, type Lang } from '../i18n';
import { LAYERS, quantileBreaks, type LayerId, type LayerState } from '../map/layers';
import { CLASS_BREAKS, CLASS_COLORS } from '../mcda/wlc';
import type { ScoredDistrict } from '../types';

interface GhsMeta { breaks: number[]; colors: string[] }

export default function Legend(p: {
  lang: Lang;
  layers: Record<LayerId, LayerState>;
  fc: DistrictFC;
  scored: ScoredDistrict[] | null;
  method: string | null;
  ghs: GhsMeta | null;
  open: boolean;
  setOpen: (o: boolean) => void;
}) {
  const t = DICT[p.lang];
  const active = LAYERS.filter((l) => p.layers[l.id].on);
  if (!active.length) return null;
  return (
    <div className={`legend ${p.open ? '' : 'closed'}`}>
      <button className="legend-head" onClick={() => p.setOpen(!p.open)} aria-expanded={p.open}>
        <span>{t.legend}</span>
        <span className="chev">{p.open ? '▾' : '▴'}</span>
      </button>
      {p.open && active.map((l) => {
        if (l.id === 'lst')
          return (
            <details key={l.id} className="lg-block" open>
              <summary className="lg-title">{l.label(t)}</summary>
              <div className="lst-ramp" />
              <div className="lg-ends"><span>{t.lstLow}</span><span>{t.lstHigh}</span></div>
              <div className="lg-note">{t.lstLegendNote}</div>
            </details>
          );
        if (l.id === 'ghspop' && p.ghs)
          return (
            <details key={l.id} className="lg-block" open>
              <summary className="lg-title">{l.label(t)} <span className="unit">({t.ghsUnit})</span></summary>
              {p.ghs.colors.map((c, i) => (
                <div className="lg-row" key={c}>
                  <i style={{ background: c }} />
                  {fmt(p.lang, p.ghs!.breaks[i], 0)} – {fmt(p.lang, p.ghs!.breaks[i + 1], 0)}
                </div>
              ))}
            </details>
          );
        if (l.kind === 'vector')
          return (
            <div key={l.id} className="lg-block">
              <div className="lg-row">
                <i style={{ background: l.style!.fillColor, borderColor: l.style!.color, opacity: Math.max(0.35, p.layers[l.id].opacity) }} />
                <span>
                  <b>{l.label(t)}</b>
                  <br />
                  <span className="muted">
                    {l.id === 'hotspots' ? t.hotLegend : l.id === 'buffers' ? t.bufLegend : l.id === 'coverage' ? t.covLegend : t.invLegend}
                  </span>
                </span>
              </div>
            </div>
          );
        if (l.kind === 'choro') {
          const br = quantileBreaks(p.fc.features.map((f) => f.properties[l.field!] as number));
          return (
            <details key={l.id} className="lg-block" open>
              <summary className="lg-title">{l.label(t)} <span className="unit">({l.unit!(t)})</span></summary>
              {l.ramp!.map((c, i) => (
                <div className="lg-row" key={c}>
                  <i style={{ background: c }} />
                  {fmt(p.lang, br[i], l.decimals)} – {fmt(p.lang, br[i + 1], l.decimals)}
                </div>
              ))}
              <div className="lg-note">{p.lang === 'tr' ? 'Sınıflar: 5 eşit sayılı dilim (kantil)' : 'Classes: 5 quantiles'}</div>
            </details>
          );
        }
        if (l.kind === 'priority') {
          if (!p.scored) return <div key={l.id} className="lg-block lg-note">{t.needsMethod}</div>;
          const counts = [0, 0, 0, 0, 0];
          p.scored.forEach((s) => counts[s.cls]++);
          return (
            <details key={l.id} className="lg-block" open>
              <summary className="lg-title">{l.label(t)}</summary>
              <div className="lg-sub">{t.activeMethod}: <b>{p.method}</b></div>
              {[4, 3, 2, 1, 0].map((i) => (
                <div className="lg-row" key={i}>
                  <i style={{ background: CLASS_COLORS[i] }} />
                  <span className="grow">{t.classes[i]} <span className="muted">{fmt(p.lang, CLASS_BREAKS[i], 2)}–{fmt(p.lang, CLASS_BREAKS[i + 1], 2)}</span></span>
                  <b>{counts[i]}</b>
                </div>
              ))}
              <div className="lg-note">{t.relNote}</div>
            </details>
          );
        }
        return null;
      })}
    </div>
  );
}
