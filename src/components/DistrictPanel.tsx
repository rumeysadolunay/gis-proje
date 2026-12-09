import type { District, ScoredDistrict, WeightResult } from '../types';
import { DICT, fmt, methodLabel, type Lang } from '../i18n';
import { CLASS_COLORS } from '../mcda/wlc';
import InfoTip from './InfoTip';

export default function DistrictPanel(p: {
  lang: Lang;
  d: District | null;
  scored: ScoredDistrict | null;
  result: WeightResult | null;
  onZoom: () => void;
  onClose: () => void;
}) {
  const t = DICT[p.lang];
  const n0 = (v: number) => fmt(p.lang, v, 0);
  const pc = (v: number) => fmt(p.lang, v, 2);
  if (!p.d) return <div className="empty">{t.selectDistrict}</div>;
  const d = p.d;
  return (
    <div className="district">
      <div className="d-head">
        <h2>{d.district_name}</h2>
        <div>
          <button className="icon" title={t.zoomTo} onClick={p.onZoom}>⌖</button>
          <button className="icon" title="×" onClick={p.onClose}>×</button>
        </div>
      </div>
      <Metric label={t.totalPop} info={t.info.pop} value={`${n0(d.pop_tuik_2025)} ${t.people}`} />
      <Metric
        label={t.gpc}
        info={t.info.gpc}
        color="#3F8A5A"
        value={`${pc(d.green_per_capita)} ${t.m2pp}`}
        dot
      />
      <Metric label={t.noPark} info={t.info.park} color="#E89B50" value={`${n0(d.park_def_pop_tuik)} ${t.people} (${pc(d.park_def_pct)}%)`} pct={d.park_def_pct} />
      <Metric label={t.heatExp} info={t.info.heat} color="#C44343" value={`${n0(d.hot_pop_tuik)} ${t.people} (${pc(d.hot_pct_temp)}%)`} pct={d.hot_pct_temp} />
      <Metric label={t.vulnPop} info={t.info.vuln} color="#8D78B7" value={`${n0(d.vulnerable_pop)} ${t.people} (${pc(d.vulnerable_pop_pct)}%)`} pct={d.vulnerable_pop_pct} />
      {p.scored && p.result?.weights && (
        <div className="prio-card">
          <div className="pc-title">{t.prioInfo}</div>
          <div className="pc-row"><span>{t.activeMethod}</span><b>{methodLabel(t, p.result.method)}</b></div>
          <div className="pc-row"><span>{t.prioScore}</span><b>{fmt(p.lang, p.scored.score, 3)}</b></div>
          <div className="pc-row">
            <span>{t.prioClass}</span>
            <b><i className="sw" style={{ background: CLASS_COLORS[p.scored.cls] }} />{t.classes[p.scored.cls]}</b>
          </div>
          <div className="pc-row"><span>{t.prioRank}</span><b>{p.scored.rank} / 39</b></div>
        </div>
      )}
    </div>
  );
}

function Metric(p: { label: string; info: string; value: string; color?: string; pct?: number; dot?: boolean }) {
  return (
    <div className="metric" style={{ borderLeftColor: p.color ?? '#CBD5CF' }}>
      <div className="m-label">
        {p.label} <InfoTip text={p.info} />
      </div>
      <div className="m-value">{p.value}</div>
      {p.pct !== undefined && (
        <div className="m-bar">
          <span style={{ width: `${Math.min(100, Math.max(0, p.pct))}%`, background: p.color }} />
        </div>
      )}
    </div>
  );
}
