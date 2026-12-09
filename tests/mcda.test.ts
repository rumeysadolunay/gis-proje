import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { criticWeights } from '../src/mcda/critic';
import { entropyWeights } from '../src/mcda/entropy';
import { equalWeights } from '../src/mcda/equal';
import { ahpExisting, ahpPairwise, buildMatrix, type PairJudgement } from '../src/mcda/ahp';
import { classify, scoreDistricts, weightsValid } from '../src/mcda/wlc';
import { averageRanks, spearman } from '../src/mcda/spearman';
import type { District } from '../src/types';

const gj = JSON.parse(readFileSync(new URL('../public/data/districts.geojson', import.meta.url), 'utf8'));
const ds: District[] = gj.features.map((f: { properties: District }) => f.properties);
const ref = JSON.parse(readFileSync(new URL('./reference_numpy.json', import.meta.url), 'utf8'));
const W = (w: { heat: number; park: number; vuln: number; green: number }) => [w.heat, w.park, w.vuln, w.green];
const ref0 = { title: '', doi: '', authorYear: '', expert: '' };

describe('data', () => {
  it('has 39 districts with unique ids and criteria in [0,1]', () => {
    expect(ds.length).toBe(39);
    expect(new Set(ds.map((d) => d.district_id)).size).toBe(39);
    for (const d of ds) for (const k of ['norm_heat', 'norm_park', 'norm_vuln', 'norm_green'] as const) {
      expect(d[k]).toBeGreaterThanOrEqual(0);
      expect(d[k]).toBeLessThanOrEqual(1);
    }
  });
});

describe('equal', () => {
  it('assigns 25% each', () => {
    expect(W(equalWeights().weights!)).toEqual([0.25, 0.25, 0.25, 0.25]);
  });
});

describe('CRITIC', () => {
  it('matches the independent numpy implementation', () => {
    const r = criticWeights(ds);
    W(r.weights!).forEach((w, i) => expect(w).toBeCloseTo(ref.critic[i], 12));
    expect(W(r.weights!).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
  it('refuses constant criteria', () => {
    const c = ds.map((d) => ({ ...d, norm_vuln: 0.5 }));
    const r = criticWeights(c);
    expect(r.weights).toBeNull();
    expect(r.errors).toContain('critic.constant:vuln');
  });
});

describe('Entropy', () => {
  it('matches the independent numpy implementation', () => {
    const r = entropyWeights(ds);
    W(r.weights!).forEach((w, i) => expect(w).toBeCloseTo(ref.entropy[i], 12));
  });
  it('refuses an all-zero column', () => {
    const r = entropyWeights(ds.map((d) => ({ ...d, norm_heat: 0 })));
    expect(r.weights).toBeNull();
    expect(r.errors).toContain('entropy.zeroColumn:heat');
  });
  it('refuses zero diversification', () => {
    const r = entropyWeights(ds.map((d) => ({ ...d, norm_heat: 0.3, norm_park: 0.3, norm_vuln: 0.3, norm_green: 0.3 })));
    expect(r.weights).toBeNull();
    expect(r.errors).toContain('entropy.zeroDiv');
  });
});

describe('AHP', () => {
  const j: PairJudgement[] = [
    { prefer: 'a', intensity: 3 }, { prefer: 'a', intensity: 5 }, { prefer: 'a', intensity: 7 },
    { prefer: 'a', intensity: 3 }, { prefer: 'a', intensity: 5 }, { prefer: 'a', intensity: 3 },
  ];
  it('builds a reciprocal matrix', () => {
    const m = buildMatrix(j);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) expect(m[i][k] * m[k][i]).toBeCloseTo(1, 12);
  });
  it('matches numpy eigen decomposition', () => {
    const r = ahpPairwise(j);
    const d = r.details as { lambdaMax: number; cr: number };
    W(r.weights!).forEach((w, i) => expect(w).toBeCloseTo(ref.ahp_w[i], 10));
    expect(d.lambdaMax).toBeCloseTo(ref.ahp_lmax, 10);
    expect(d.cr).toBeCloseTo(ref.ahp_cr, 10);
  });
  it('all-equal judgements give CR = 0 and equal weights', () => {
    const r = ahpPairwise(Array(6).fill({ prefer: 'a', intensity: 1 }));
    expect((r.details as { cr: number }).cr).toBe(0);
    W(r.weights!).forEach((w) => expect(w).toBeCloseTo(0.25, 12));
  });
  it('rejects inconsistent judgements (CR > 0.10)', () => {
    const bad: PairJudgement[] = [
      { prefer: 'a', intensity: 9 }, { prefer: 'b', intensity: 9 }, { prefer: 'a', intensity: 9 },
      { prefer: 'a', intensity: 9 }, { prefer: 'b', intensity: 9 }, { prefer: 'a', intensity: 9 },
    ];
    const r = ahpPairwise(bad);
    expect(r.weights).toBeNull();
    expect(r.errors).toContain('ahp.inconsistent');
  });
  it('validates existing weights', () => {
    expect(ahpExisting({ heat: '40', park: '30', vuln: '20', green: '10' }, ref0).weights).not.toBeNull();
    expect(ahpExisting({ heat: '40', park: '30', vuln: '20', green: '9.95' }, ref0).weights).not.toBeNull();
    expect(ahpExisting({ heat: '40', park: '30', vuln: '20', green: '5' }, ref0).errors).toContain('ahp.sum');
    expect(ahpExisting({ heat: '40', park: '30', vuln: '', green: '30' }, ref0).errors).toContain('ahp.missing:vuln');
    expect(ahpExisting({ heat: '-10', park: '50', vuln: '30', green: '30' }, ref0).errors).toContain('ahp.negative:heat');
  });
});

describe('WLC, classes, ranking', () => {
  it('scores match numpy (CRITIC weights) and lie in [0,1]', () => {
    const w = criticWeights(ds).weights!;
    expect(weightsValid(w)).toBe(true);
    const s = scoreDistricts(ds, w);
    for (const r of s) {
      const i = ref.ids.indexOf(r.id);
      expect(r.score).toBeCloseTo(ref.critic_scores[i], 12);
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(1);
    }
    for (let i = 1; i < s.length; i++) expect(s[i - 1].score).toBeGreaterThanOrEqual(s[i].score);
    expect(s.map((r) => r.rank)).toEqual(Array.from({ length: 39 }, (_, i) => i + 1));
  });
  it('classifies with closed lower bounds and 1.0 in the last class', () => {
    expect([0, 0.1999, 0.2, 0.4, 0.6, 0.7999, 0.8, 1].map(classify)).toEqual([0, 0, 1, 2, 3, 3, 4, 4]);
  });
});

describe('Spearman', () => {
  it('handles ties with average ranks', () => {
    expect(averageRanks([3, 1, 3, 2])).toEqual([1.5, 4, 1.5, 3]);
    expect(spearman([1, 2, 3, 4], [1, 2, 3, 4])).toBeCloseTo(1, 12);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 12);
    // scipy.stats.spearmanr([1,2,2,3],[1,3,2,4]).correlation = 0.9486832980505138
    expect(spearman([1, 2, 2, 3], [1, 3, 2, 4])).toBeCloseTo(0.9486832980505138, 12);
  });
});
