import { useCallback, useEffect, useMemo, useState } from 'react';
import type { District, MethodId, Scenario } from './types';
import { DICT, fmt, methodLabel, type Lang } from './i18n';
import { fetchJson, loadDistricts, type DistrictFC } from './data/load';
import MapView, { type FocusRequest } from './map/MapView';
import { initialLayerState, type BasemapId, type LayerId, type LayerState } from './map/layers';
import LayerPanel from './components/LayerPanel';
import McdaPanel, { computeWeights, initialAhp, type AhpInputs } from './components/McdaPanel';
import DistrictPanel from './components/DistrictPanel';
import RankingPanel from './components/RankingPanel';
import CompareView from './components/CompareView';
import Legend from './components/Legend';
import { scoreDistricts, weightsValid } from './mcda/wlc';

type Tab = 'map' | 'priority' | 'compare';

const MQ = '(max-width: 760px)';
function useIsMobile() {
  const [m, setM] = useState(() => window.matchMedia(MQ).matches);
  useEffect(() => {
    const q = window.matchMedia(MQ);
    const h = () => setM(q.matches);
    q.addEventListener('change', h);
    return () => q.removeEventListener('change', h);
  }, []);
  return m;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') as Lang) || 'tr');
  const t = DICT[lang];
  const [fc, setFc] = useState<DistrictFC | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('map');
  const [layers, setLayers] = useState(initialLayerState);
  const [basemap, setBasemap] = useState<BasemapId>('osm');
  const [loading, setLoading] = useState<Partial<Record<LayerId, boolean>>>({});
  const [method, setMethod] = useState<MethodId | null>(null);
  const [ahp, setAhp] = useState<AhpInputs>(initialAhp);
  const [ahpApplied, setAhpApplied] = useState<AhpInputs | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const mobile = useIsMobile();
  const [left, setLeft] = useState(() => !window.matchMedia(MQ).matches);
  const [right, setRight] = useState(false);
  const [bottom, setBottom] = useState(() => !window.matchMedia(MQ).matches);
  const [legendOpen, setLegendOpen] = useState(() => !window.matchMedia(MQ).matches);
  const [scenarios, setScenarios] = useState<[Scenario | null, Scenario | null]>([null, null]);
  const [query, setQuery] = useState('');
  const [ghs, setGhs] = useState<{ breaks: number[]; colors: string[] } | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('lang', lang);
  }, [lang]);

  useEffect(() => {
    loadDistricts().then(setFc).catch((e) => setErr(String(e.message ?? e)));
    fetchJson<{ breaks: number[]; colors: string[] }>('data/ghspop.json').then(setGhs).catch(() => {});
  }, []);

  const districts: District[] = useMemo(() => fc?.features.map((f) => f.properties) ?? [], [fc]);
  const byId = useMemo(() => new Map(districts.map((d) => [d.district_id, d])), [districts]);

  const result = useMemo(() => (fc ? computeWeights(method, districts, ahp, method === 'ahp' ? ahpApplied : null) : null), [fc, method, districts, ahp, ahpApplied]);
  const scored = useMemo(() => (result?.weights && weightsValid(result.weights) ? scoreDistricts(districts, result.weights) : null), [result, districts]);
  const scoredById = useMemo(() => (scored ? new Map(scored.map((s) => [s.id, s])) : null), [scored]);

  // turn on the priority map automatically the first time a valid scenario exists
  useEffect(() => {
    if (scored) setLayers((s) => (s.priority.on ? s : exclusive(s, 'priority', true)));
    else setLayers((s) => (s.priority.on ? { ...s, priority: { ...s.priority, on: false } } : s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!scored]);

  const setLayer = useCallback((id: LayerId, patch: Partial<LayerState>) => {
    setLayers((s) => (patch.on !== undefined ? exclusive({ ...s, [id]: { ...s[id], ...patch } }, id, patch.on) : { ...s, [id]: { ...s[id], ...patch } }));
  }, []);

  const pick = useCallback((id: number | null) => {
    setSelectedId(id);
    if (id !== null) {
      setRight(true);
      if (window.matchMedia(MQ).matches) setLeft(false);
    }
  }, []);
  const goTab = (k: Tab) => {
    setTab(k);
    if (mobile) setLeft(false);
  };
  const pickAndZoom = useCallback((id: number) => {
    pick(id);
    setFocus({ id, nonce: Date.now() });
    setTab((tb) => (tb === 'compare' || tb === 'priority' ? 'map' : tb));
  }, [pick]);

  const ahpDirty = JSON.stringify(ahp) !== JSON.stringify(ahpApplied);

  const save = (slot: 0 | 1) => {
    if (!result?.weights || !scored) return;
    const label =
      methodLabel(t, result.method) +
      (result.method === 'ahp' ? ` — ${result.variant === 'existing' ? t.ahpExisting.slice(4) : t.ahpPairwise.slice(4)}` : '');
    const sc: Scenario = { label, method: result.method, variant: result.variant, weights: result.weights, scored, reference: result.reference, savedAt: new Date().toISOString() };
    setScenarios((s) => (slot === 0 ? [sc, s[1]] : [s[0], sc]));
  };

  const matches = query.trim()
    ? districts.filter((d) => d.district_name.toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr'))).slice(0, 8)
    : [];

  if (err)
    return (
      <div className="fatal">
        <h2>{t.dataError}</h2>
        <pre>{err}</pre>
      </div>
    );
  if (!fc) return <div className="fatal">{t.loading}</div>;

  const selected = selectedId !== null ? byId.get(selectedId) ?? null : null;

  return (
    <div className={`app ${left ? '' : 'no-left'} ${right && tab !== 'compare' ? '' : 'no-right'} ${mobile ? 'is-mobile' : ''}`}>
      <header>
        <div className="brand">
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden>
            <circle cx="16" cy="16" r="15" fill="#163D32" />
            <path d="M16 6c-5.5 5.5-6.5 12-1 18.5 5.5-5.5 6.5-12.5 1-18.5z" fill="#A8C3A0" />
          </svg>
          <div>
            <div className="name">{t.appName}</div>
            <div className="sub">{t.appSubtitle}</div>
          </div>
        </div>
        <nav>
          {(['map', 'priority', 'compare'] as Tab[]).map((k) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => goTab(k)}>
              {k === 'map' ? t.tabMap : k === 'priority' ? t.tabPriority : t.tabCompare}
              {k === 'compare' && <span className="badge">{scenarios.filter(Boolean).length}/2</span>}
            </button>
          ))}
        </nav>
        <div className="search">
          <input value={query} placeholder={t.searchDistrict} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter' && matches[0]) {
              pickAndZoom(matches[0].district_id);
              setQuery('');
            }
          }} />
          {matches.length > 0 && (
            <ul>
              {matches.map((d) => (
                <li key={d.district_id} onMouseDown={() => {
                  pickAndZoom(d.district_id);
                  setQuery('');
                }}>{d.district_name}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="lang">
          <button className={lang === 'tr' ? 'on' : ''} onClick={() => setLang('tr')}>TR</button>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
        </div>
        <a className="logout" href="/__auth/logout" title={t.logout} aria-label={t.logout}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
        </a>
      </header>

      <aside className="left">
        <button className="collapse" onClick={() => setLeft(!left)} title={t.layerPanel}>{left ? '‹' : '›'}</button>
        <div className="drawer-head">
          <b>{t.layerPanel}</b>
          <button className="icon" onClick={() => setLeft(false)} aria-label={t.close}>×</button>
        </div>
        <div className="scroll">
              <McdaPanel
                lang={lang}
                method={method}
                setMethod={setMethod}
                ahp={ahp}
                setAhp={setAhp}
                applyAhp={() => setAhpApplied(JSON.parse(JSON.stringify(ahp)))}
                ahpDirty={ahpDirty}
                result={result}
                onSave={save}
                savedFlags={[!!scenarios[0], !!scenarios[1]]}
              />
              {tab === 'map' && (
                <LayerPanel lang={lang} layers={layers} setLayer={setLayer} basemap={basemap} setBasemap={setBasemap} hasScenario={!!scored} loading={loading} />
              )}
        </div>
      </aside>

      <main>
        <div className={`view-map ${tab === 'map' ? '' : 'hidden'}`}>
          <div className="map-wrap" id="map-wrap">
            <MapView
              fc={fc}
              layers={layers}
              basemap={basemap}
              scored={scoredById}
              selectedId={selectedId}
              onSelect={pick}
              focus={focus}
              lang={lang}
              resetNonce={resetNonce}
              onLoading={(id, l) => setLoading((s) => ({ ...s, [id]: l }))}
            />
            <div className="map-tools">
              <button title={t.resetView} onClick={() => setResetNonce(Date.now())}>⤢</button>
              <button title={t.fullscreen} onClick={() => {
                const el = document.getElementById('map-wrap')!;
                if (document.fullscreenElement) document.exitFullscreen();
                else el.requestFullscreen?.();
              }}>⛶</button>
            </div>
            <Legend open={legendOpen} setOpen={setLegendOpen} lang={lang} layers={layers} fc={fc} scored={scored} method={result?.weights ? methodLabel(t, result.method) : null} ghs={ghs} />
            {!right && selected && (
              <button className="reopen-right" onClick={() => setRight(true)}>{t.districtInfo}: {selected.district_name}</button>
            )}
          </div>
          <div className={`bottom ${bottom ? '' : 'collapsed'} ${scored ? '' : 'idle'}`}>
            <button className="bottom-toggle" onClick={() => setBottom(!bottom)}>
              {bottom ? '▾' : '▴'} {t.top10}
              {scored && <span className="muted"> · {methodLabel(t, result!.method)} · #1 {scored[0].name} ({fmt(lang, scored[0].score, 3)})</span>}
            </button>
            {bottom && (
              <RankingPanel lang={lang} scored={scored} byId={byId} result={result} fc={fc} onPick={pickAndZoom} selectedId={selectedId} compact />
            )}
          </div>
        </div>
        {tab === 'priority' && (
          <div className="view-priority">
            <RankingPanel lang={lang} scored={scored} byId={byId} result={result} fc={fc} onPick={pickAndZoom} selectedId={selectedId} />
          </div>
        )}
        {tab === 'compare' && (
          <div className="view-compare">
            <CompareView lang={lang} fc={fc} scenarios={scenarios} clear={(i) => setScenarios((s) => (i === 0 ? [null, s[1]] : [s[0], null]))} onPick={pickAndZoom} />
          </div>
        )}
      </main>

      {tab !== 'compare' && (
        <aside className="right">
          <button className="collapse" onClick={() => setRight(!right)} title={t.districtInfo}>{right ? '›' : '‹'}</button>
          <div className="sheet-handle" onClick={() => setRight(false)} />
          <div className="scroll">
            <h3 className="right-title">{t.districtInfo}</h3>
            <DistrictPanel
              lang={lang}
              d={selected}
              scored={selectedId !== null && scoredById ? scoredById.get(selectedId) ?? null : null}
              result={result}
              onZoom={() => selectedId !== null && setFocus({ id: selectedId, nonce: Date.now() })}
              onClose={() => {
                setSelectedId(null);
                setRight(false);
              }}
            />
          </div>
        </aside>
      )}
      {mobile && (
        <nav className="mobile-nav">
          <button className={left ? 'on' : ''} onClick={() => setLeft(!left)}>
            <svg viewBox="0 0 24 24"><path d="M12 3 2 8l10 5 10-5-10-5zm-8.5 9L12 16.3 20.5 12 22 12.8 12 18 2 12.8z" /></svg>
            <span>{t.panelBtn}</span>
          </button>
          {(['map', 'priority', 'compare'] as Tab[]).map((k) => (
            <button key={k} className={tab === k && !left ? 'on' : ''} onClick={() => goTab(k)}>
              {k === 'map' ? (
                <svg viewBox="0 0 24 24"><path d="M9 3 3 5.5v15.5l6-2.5 6 2.5 6-2.5V3l-6 2.5L9 3zm0 2.2 6 2.5v11.1l-6-2.5V5.2z" /></svg>
              ) : k === 'priority' ? (
                <svg viewBox="0 0 24 24"><path d="M4 20h3V10H4v10zm6 0h3V4h-3v16zm6 0h3v-7h-3v7z" /></svg>
              ) : (
                <svg viewBox="0 0 24 24"><path d="M3 5h8v14H3V5zm10 0h8v14h-8V5zm2 2v10h4V7h-4z" /></svg>
              )}
              <span>{k === 'map' ? t.navMap : k === 'priority' ? t.navPriority : t.navCompare}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** District-level thematic layers share the same polygons, so only one is shown at a time. */
function exclusive(s: Record<LayerId, LayerState>, id: LayerId, on: boolean): Record<LayerId, LayerState> {
  const thematic: LayerId[] = ['popTotal', 'vulnPct', 'heatPct', 'parkDef', 'gpc', 'priority'];
  const n = { ...s, [id]: { ...s[id], on } };
  if (on && thematic.includes(id)) for (const k of thematic) if (k !== id) n[k] = { ...n[k], on: false };
  return n;
}
