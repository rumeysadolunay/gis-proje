import { DICT, type Lang } from '../i18n';
import { BASEMAPS, LAYERS, type BasemapId, type LayerId, type LayerState } from '../map/layers';
import InfoTip from './InfoTip';

const GROUPS = ['env', 'pop', 'access', 'decision'] as const;

export default function LayerPanel(p: {
  lang: Lang;
  layers: Record<LayerId, LayerState>;
  setLayer: (id: LayerId, s: Partial<LayerState>) => void;
  basemap: BasemapId;
  setBasemap: (b: BasemapId) => void;
  hasScenario: boolean;
  loading: Partial<Record<LayerId, boolean>>;
}) {
  const t = DICT[p.lang];
  const gName = { env: t.grpEnv, pop: t.grpPop, access: t.grpAccess, decision: t.grpDecision };
  const bmName: Record<BasemapId, string> = { osm: t.bmOsm, sat: t.bmSat };
  return (
    <section className="panel-section">
      <div className="section-head">
        <div>
          <h2>{t.mapLayers}</h2>
        </div>
      </div>
      <h3>{t.basemap}</h3>
      <div className="seg">
        {(Object.keys(BASEMAPS) as BasemapId[]).map((b) => (
          <button key={b} className={p.basemap === b ? 'on' : ''} onClick={() => p.setBasemap(b)}>
            {bmName[b]}
          </button>
        ))}
      </div>
      <h3>{t.layers}</h3>
      {GROUPS.map((g) => (
        <details key={g} open={g === 'env' || g === 'decision'} className="layer-group">
          <summary>{gName[g]}</summary>
          {LAYERS.filter((l) => l.group === g).map((l) => {
            const st = p.layers[l.id];
            const disabled = l.kind === 'priority' && !p.hasScenario;
            return (
              <div key={l.id} className={`layer-row ${st.on ? 'active' : ''}`}>
                <label className="layer-toggle">
                  <input type="checkbox" checked={st.on} disabled={disabled} onChange={(e) => p.setLayer(l.id, { on: e.target.checked })} />
                  <span>{l.label(t)}</span>
                  {p.loading[l.id] && <span className="spinner" />}
                  {l.info && <InfoTip text={l.info(t)} />}
                </label>
                {disabled && <div className="hint">{t.needsMethod}</div>}
                {st.on && (
                  <div className="opacity">
                    <span>{t.opacity}</span>
                    <input type="range" min={0} max={1} step={0.05} value={st.opacity} onChange={(e) => p.setLayer(l.id, { opacity: Number(e.target.value) })} />
                    <span className="num">{Math.round(st.opacity * 100)}%</span>
                  </div>
                )}
              </div>
            );
          })}
          {g === 'access' && <div className="hint">{t.parks2haNote}</div>}
        </details>
      ))}
    </section>
  );
}
