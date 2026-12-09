import { useState } from 'react';
import type { District, ScoredDistrict, WeightResult } from '../types';
import { DICT, fmt, methodLabel, type Lang } from '../i18n';
import { CLASS_COLORS } from '../mcda/wlc';
import type { DistrictFC } from '../data/load';

export default function RankingPanel(p: {
  lang: Lang;
  scored: ScoredDistrict[] | null;
  byId: Map<number, District>;
  result: WeightResult | null;
  fc: DistrictFC;
  onPick: (id: number) => void;
  selectedId: number | null;
  compact?: boolean;
}) {
  const t = DICT[p.lang];
  const [scope, setScope] = useState<'top10' | 'all'>('top10');
  const [busy, setBusy] = useState(false);
  if (!p.scored || !p.result?.weights) return <div className="empty">{t.noScenario}</div>;
  const rows = scope === 'top10' ? p.scored.slice(0, 10) : p.scored;
  const max = Math.max(...rows.map((r) => r.score), 0.0001);
  return (
    <div className={`ranking ${p.compact ? 'compact' : ''}`}>
      <div className="rank-tools">
        <div className="seg small">
          <button className={scope === 'top10' ? 'on' : ''} onClick={() => setScope('top10')}>{t.top10}</button>
          <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>{t.all39}</button>
        </div>
        <span className="muted">{t.activeMethod}: <b>{methodLabel(t, p.result.method)}</b></span>
        <span className="grow" />
        <button onClick={async () => (await import('../report/export')).exportCsv(p.lang, scope, p.scored!, p.byId, p.result!)}>{t.exportCsv}</button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await (await import('../report/export')).exportPdf(p.lang, scope, p.scored!, p.byId, p.result!, p.fc);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? '…' : t.exportPdf}
        </button>
      </div>
      <div className="rank-body">
        <table className="rtab">
          <thead>
            <tr>
              <th>{t.rank}</th>
              <th>{t.district}</th>
              <th className="barcol">{t.score}</th>
              <th>{t.cls}</th>
              <th>{t.heatPct}</th>
              <th>{t.parkPct}</th>
              <th>{t.vulnPct}</th>
              <th>{t.gpcShort}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = p.byId.get(r.id)!;
              return (
                <tr key={r.id} onClick={() => p.onPick(r.id)} className={p.selectedId === r.id ? 'sel' : ''}>
                  <td className="num">{r.rank}</td>
                  <td className="name">{r.name}</td>
                  <td className="barcol">
                    <span className="sbar">
                      <span style={{ width: `${(r.score / max) * 100}%`, background: CLASS_COLORS[r.cls] }} />
                    </span>
                    <span className="num">{fmt(p.lang, r.score, 3)}</span>
                  </td>
                  <td><i className="sw" style={{ background: CLASS_COLORS[r.cls] }} />{t.classes[r.cls]}</td>
                  <td className="num">{fmt(p.lang, d.hot_pct_temp, 2)}</td>
                  <td className="num">{fmt(p.lang, d.park_def_pct, 2)}</td>
                  <td className="num">{fmt(p.lang, d.vulnerable_pop_pct, 2)}</td>
                  <td className="num">{fmt(p.lang, d.green_per_capita, 2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
