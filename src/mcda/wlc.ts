import { CRITERIA, NORM_FIELD, type District, type ScoredDistrict, type Weights } from '../types';

export const CLASS_BREAKS = [0, 0.2, 0.4, 0.6, 0.8, 1];
export const CLASS_COLORS = ['#1B7837', '#8FCB7E', '#F2D249', '#EE8A3A', '#C44343'];

/** [0,0.2) [0.2,0.4) [0.4,0.6) [0.6,0.8) [0.8,1.0] */
export function classify(score: number): number {
  if (score >= 0.8) return 4;
  if (score >= 0.6) return 3;
  if (score >= 0.4) return 2;
  if (score >= 0.2) return 1;
  return 0;
}

export function wlcScore(d: District, w: Weights): number {
  return CRITERIA.reduce((s, c) => s + w[c] * (d[NORM_FIELD[c]] as number), 0);
}

/** Scores every district, ranks by score (desc), ties broken by district name (tr collation). */
export function scoreDistricts(ds: District[], w: Weights): ScoredDistrict[] {
  const rows = ds.map((d) => ({ id: d.district_id, name: d.district_name, score: wlcScore(d, w) }));
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'tr'));
  return sorted.map((r, i) => ({ ...r, rank: i + 1, cls: classify(r.score) }));
}

export function weightsValid(w: Weights): boolean {
  const vals = CRITERIA.map((c) => w[c]);
  const s = vals.reduce((a, b) => a + b, 0);
  return vals.every((v) => v >= 0 && Number.isFinite(v)) && Math.abs(s - 1) < 1e-3;
}
