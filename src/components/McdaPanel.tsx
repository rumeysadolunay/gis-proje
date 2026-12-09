import { useMemo, useState } from 'react';
import { CRITERIA, CRITERION_COLOR, type District, type LiteratureRef, type MethodId, type WeightResult } from '../types';
import { DICT, criterionLabel, errText, fmt, methodLabel, type Lang, type T } from '../i18n';
import { ahpExisting, ahpPairwise, PAIRS, type AhpDetails, type PairJudgement } from '../mcda/ahp';
import { criticWeights, type CriticDetails } from '../mcda/critic';
import { entropyWeights, type EntropyDetails } from '../mcda/entropy';
import { equalWeights } from '../mcda/equal';
import InfoTip from './InfoTip';

const ABBR = ['heat', 'park', 'vuln', 'green'];

export interface AhpInputs {
  variant: 'existing' | 'pairwise';
  pct: Record<string, string>;
  ref: LiteratureRef;
  pairs: PairJudgement[];
}

export function initialAhp(): AhpInputs {
  return {
    variant: 'existing',
    pct: { heat: '', park: '', vuln: '', green: '' },
    ref: { title: '', doi: '', authorYear: '', expert: '' },
    pairs: PAIRS.map(() => ({ prefer: 'a' as const, intensity: 1 })),
  };
}

export function computeWeights(method: MethodId | null, ds: District[], ahp: AhpInputs, ahpApplied: AhpInputs | null): WeightResult | null {
  if (!method) return null;
  if (method === 'equal') return equalWeights();
  if (method === 'critic') return criticWeights(ds);
  if (method === 'entropy') return entropyWeights(ds);
  const a = ahpApplied ?? ahp;
  if (!ahpApplied) return { method: 'ahp', variant: ahp.variant, weights: null, errors: [] };
  return a.variant === 'existing' ? ahpExisting(a.pct, a.ref) : ahpPairwise(a.pairs);
}

export default function McdaPanel(p: {
  lang: Lang;
  method: MethodId | null;
  setMethod: (m: MethodId) => void;
  ahp: AhpInputs;
  setAhp: (a: AhpInputs) => void;
  applyAhp: () => void;
  ahpDirty: boolean;
  result: WeightResult | null;
  onSave: (slot: 0 | 1) => void;
  savedFlags: [boolean, boolean];
}) {
  const t = DICT[p.lang];
  const methods: { id: MethodId; desc: string }[] = [
    { id: 'ahp', desc: t.dAhp },
    { id: 'critic', desc: t.dCritic },
    { id: 'entropy', desc: t.dEntropy },
    { id: 'equal', desc: t.dEqual },
  ];
  const valid = !!p.result?.weights;
  return (
    <section className="panel-section">
      <div className="section-head">
        <div>
          <h2>{t.mcda}</h2>
          <div className="section-sub">{t.mcdaSub}</div>
        </div>
        <InfoTip text={t.info.mcda} />
      </div>
      <div className="hint step">{t.chooseMethod}</div>
      <div className="methods">
        {methods.map((m) => (
          <label key={m.id} className={`method ${p.method === m.id ? 'on' : ''}`}>
            <input type="radio" name="method" checked={p.method === m.id} onChange={() => p.setMethod(m.id)} />
            <span>
              <b>{methodLabel(t, m.id)}</b>
              <small>{m.desc}</small>
            </span>
          </label>
        ))}
      </div>
      {p.method === 'ahp' && <AhpForm {...p} t={t} />}
      {p.result && p.result.errors.length > 0 && (
        <div className="errbox">
          {p.result.errors.map((e) => (
            <div key={e}>{errText(t, e)}</div>
          ))}
        </div>
      )}
      {valid && <WeightBars lang={p.lang} result={p.result!} />}
      {p.result?.details != null && <Details lang={p.lang} result={p.result} />}
      {valid && (
        <div className="save-row">
          <button onClick={() => p.onSave(0)}>{p.savedFlags[0] ? '✓ ' : ''}{t.saveA}</button>
          <button onClick={() => p.onSave(1)}>{p.savedFlags[1] ? '✓ ' : ''}{t.saveB}</button>
        </div>
      )}
    </section>
  );
}

function AhpForm(p: { lang: Lang; t: T; ahp: AhpInputs; setAhp: (a: AhpInputs) => void; applyAhp: () => void; ahpDirty: boolean }) {
  const { t, ahp } = p;
  const total = CRITERIA.reduce((s, c) => s + (Number((ahp.pct[c] || '0').replace(',', '.')) || 0), 0);
  const live = useMemo(() => (ahp.variant === 'pairwise' ? ahpPairwise(ahp.pairs) : null), [ahp]);
  const cr = live ? (live.details as AhpDetails).cr : null;
  return (
    <div className="ahp">
      <div className="seg">
        <button className={ahp.variant === 'existing' ? 'on' : ''} onClick={() => p.setAhp({ ...ahp, variant: 'existing' })}>
          {t.ahpExisting}
        </button>
        <button className={ahp.variant === 'pairwise' ? 'on' : ''} onClick={() => p.setAhp({ ...ahp, variant: 'pairwise' })}>
          {t.ahpPairwise}
        </button>
      </div>
      {ahp.variant === 'existing' ? (
        <>
          <div className="hint">{t.ahpExistingNote}</div>
          {CRITERIA.map((c) => (
            <div key={c} className="wfield">
              <i style={{ background: CRITERION_COLOR[c] }} />
              <span>{criterionLabel(t, c)}</span>
              <input
                className="wnum"
                inputMode="decimal"
                value={ahp.pct[c]}
                placeholder="%"
                aria-label={criterionLabel(t, c)}
                onChange={(e) => p.setAhp({ ...ahp, pct: { ...ahp.pct, [c]: e.target.value } })}
              />
              <em>%</em>
              <span />
              <input
                className="wslider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={Number((ahp.pct[c] || '0').replace(',', '.')) || 0}
                aria-label={criterionLabel(t, c)}
                onChange={(e) => p.setAhp({ ...ahp, pct: { ...ahp.pct, [c]: e.target.value } })}
              />
            </div>
          ))}
          <div className={`total ${Math.abs(total - 100) <= 0.1 ? 'ok' : 'bad'}`}>
            {t.total}: {fmt(p.lang, total, 2)}%
          </div>
          <details className="ref">
            <summary>{t.reference}</summary>
            {(['title', 'doi', 'authorYear', 'expert'] as const).map((k) => (
              <input
                key={k}
                placeholder={{ title: t.refTitle, doi: t.refDoi, authorYear: t.refAuthor, expert: t.refExpert }[k]}
                value={ahp.ref[k]}
                onChange={(e) => p.setAhp({ ...ahp, ref: { ...ahp.ref, [k]: e.target.value } })}
              />
            ))}
          </details>
        </>
      ) : (
        <>
          {PAIRS.map(([a, b], i) => {
            const j = ahp.pairs[i];
            const setJ = (nj: PairJudgement) => {
              const pairs = ahp.pairs.slice();
              pairs[i] = nj;
              p.setAhp({ ...ahp, pairs });
            };
            return (
              <div key={i} className="pair">
                <div className="pair-names">
                  <button className={j.prefer === 'a' && j.intensity > 1 ? 'on' : ''} onClick={() => setJ({ ...j, prefer: 'a', intensity: Math.max(j.intensity, 2) })}>
                    <i style={{ background: CRITERION_COLOR[CRITERIA[a]] }} />
                    {criterionLabel(t, CRITERIA[a])}
                  </button>
                  <button className={j.intensity === 1 ? 'on eq' : 'eq'} onClick={() => setJ({ ...j, intensity: 1 })}>=</button>
                  <button className={j.prefer === 'b' && j.intensity > 1 ? 'on' : ''} onClick={() => setJ({ ...j, prefer: 'b', intensity: Math.max(j.intensity, 2) })}>
                    <i style={{ background: CRITERION_COLOR[CRITERIA[b]] }} />
                    {criterionLabel(t, CRITERIA[b])}
                  </button>
                </div>
                <div className="pair-scale">
                  <input type="range" min={1} max={9} step={1} value={j.intensity} onChange={(e) => setJ({ ...j, intensity: Number(e.target.value) })} />
                  <span>
                    {j.intensity} · {t.saaty[j.intensity]}
                    {j.intensity > 1 && ` (${criterionLabel(t, CRITERIA[j.prefer === 'a' ? a : b])} ${t.moreImportant})`}
                  </span>
                </div>
              </div>
            );
          })}
          {cr !== null && (
            <div className={`total ${cr <= 0.1 ? 'ok' : 'bad'}`}>
              {t.crLabel}: {fmt(p.lang, cr, 4)} — {cr <= 0.1 ? t.crOk : ''}
            </div>
          )}
          {cr !== null && cr > 0.1 && <div className="errbox">{t.crBad}</div>}
        </>
      )}
      <button className="primary" onClick={p.applyAhp} disabled={!p.ahpDirty}>
        {t.apply}
      </button>
    </div>
  );
}

export function WeightBars({ lang, result }: { lang: Lang; result: WeightResult }) {
  const t = DICT[lang];
  const w = result.weights!;
  const total = CRITERIA.reduce((s, c) => s + w[c], 0);
  return (
    <div className="wbars">
      <div className="wbars-head">
        <span>{t.weights}</span>
        <span className="muted">
          {t.activeMethod}: <b>{methodLabel(t, result.method, true)}</b>
        </span>
      </div>
      {CRITERIA.map((c) => (
        <div key={c} className="wbar">
          <span className="lbl">{criterionLabel(t, c)}</span>
          <span className="track">
            <span style={{ width: `${w[c] * 100}%`, background: CRITERION_COLOR[c] }} />
          </span>
          <span className="num">{fmt(lang, w[c] * 100, 1)}%</span>
        </div>
      ))}
      <div className="wbar total-row">
        <span className="lbl">{t.total}</span>
        <span />
        <span className="num">{fmt(lang, total * 100, 1)}%</span>
      </div>
    </div>
  );
}

function Details({ lang, result }: { lang: Lang; result: WeightResult }) {
  const t = DICT[lang];
  const f = (v: number, d = 4) => (Number.isFinite(v) ? fmt(lang, v, d) : '—');
  let body: JSX.Element | null = null;
  if (result.method === 'critic') {
    const d = result.details as CriticDetails;
    body = (
      <>
        <table className="mtab">
          <thead>
            <tr><th /><th>{t.sigma}</th><th>{t.infoContent}</th><th>{t.finalW}</th></tr>
          </thead>
          <tbody>
            {CRITERIA.map((c, j) => (
              <tr key={c}><th>{criterionLabel(t, c)}</th><td>{f(d.sigma[j])}</td><td>{f(d.info[j])}</td><td>{d.weights.length ? f(d.weights[j]) : '—'}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="mcap">{t.corrMatrix}</div>
        <Matrix rows={d.corr} f={(v) => f(v, 3)} />
        <div className="formula">Cj = σj × Σk(1 − rjk) · wj = Cj / ΣC (σ: population SD, n = 39)</div>
      </>
    );
  } else if (result.method === 'entropy') {
    const d = result.details as EntropyDetails;
    body = (
      <>
        <table className="mtab">
          <thead>
            <tr><th /><th>Σx</th><th>{t.entropyVal}</th><th>{t.divDeg}</th><th>{t.finalW}</th></tr>
          </thead>
          <tbody>
            {CRITERIA.map((c, j) => (
              <tr key={c}><th>{criterionLabel(t, c)}</th><td>{f(d.sums[j], 3)}</td><td>{f(d.entropy[j])}</td><td>{f(d.diversification[j])}</td><td>{d.weights.length ? f(d.weights[j]) : '—'}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="formula">pij = xij/Σxij · ej = −(1/ln 39) Σ pij ln pij (0·ln0 = 0) · dj = 1 − ej · wj = dj/Σd</div>
      </>
    );
  } else if (result.method === 'ahp' && result.variant === 'pairwise') {
    const d = result.details as AhpDetails;
    body = (
      <>
        <div className="mcap">{t.pairMatrix}</div>
        <Matrix rows={d.matrix} f={(v) => (v >= 1 ? fmt(lang, v, v % 1 ? 3 : 0) : `1/${fmt(lang, 1 / v, 0)}`)} />
        <table className="mtab">
          <tbody>
            {CRITERIA.map((c, j) => (
              <tr key={c}><th>{criterionLabel(t, c)}</th><td>{f(d.weights[j])}</td></tr>
            ))}
            <tr><th>{t.lambda}</th><td>{f(d.lambdaMax)}</td></tr>
            <tr><th>CI</th><td>{f(d.ci)}</td></tr>
            <tr><th>CR (RI = 0,90)</th><td>{f(d.cr)}</td></tr>
          </tbody>
        </table>
        <div className="formula">CI = (λmax − n)/(n − 1) · CR = CI/RI · n = 4</div>
      </>
    );
  }
  if (!body) return null;
  return (
    <details className="calc">
      <summary>{t.calcDetails}</summary>
      {body}
    </details>
  );
}

function Matrix({ rows, f }: { rows: number[][]; f: (v: number) => string }) {
  return (
    <table className="mtab matrix">
      <thead>
        <tr><th />{ABBR.map((a) => <th key={a}>{a}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}><th>{ABBR[i]}</th>{r.map((v, k) => <td key={k}>{f(v)}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

export function useAhpState() {
  const [ahp, setAhp] = useState<AhpInputs>(initialAhp);
  const [applied, setApplied] = useState<AhpInputs | null>(null);
  return { ahp, setAhp, applied, setApplied };
}
