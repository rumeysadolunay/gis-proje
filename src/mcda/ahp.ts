import { CRITERIA, type LiteratureRef, type WeightResult, type Weights } from '../types';

export const RI4 = 0.9;
export const PAIRS: [number, number][] = [
  [0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],
];

/** One pairwise judgement: which criterion of the pair is preferred, and Saaty intensity 1-9. */
export interface PairJudgement {
  prefer: 'a' | 'b';
  intensity: number; // 1..9 (1 = equal importance)
}

export interface AhpDetails {
  matrix: number[][];
  weights: number[];
  lambdaMax: number;
  ci: number;
  cr: number;
}

export function buildMatrix(j: PairJudgement[]): number[][] {
  const n = CRITERIA.length;
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, k): number => (i === k ? 1 : 0)));
  PAIRS.forEach(([p, q], idx) => {
    const { prefer, intensity } = j[idx];
    const v = prefer === 'a' ? intensity : 1 / intensity;
    a[p][q] = v;
    a[q][p] = 1 / v;
  });
  return a;
}

/** Principal eigenvector by power iteration (converges for positive reciprocal matrices). */
export function principalEigen(a: number[][]): { w: number[]; lambdaMax: number } {
  const n = a.length;
  let w = Array(n).fill(1 / n);
  for (let it = 0; it < 1000; it++) {
    const nw = a.map((r) => r.reduce((s, v, k) => s + v * w[k], 0));
    const s = nw.reduce((x, y) => x + y, 0);
    const norm = nw.map((v) => v / s);
    const diff = norm.reduce((d, v, i) => Math.max(d, Math.abs(v - w[i])), 0);
    w = norm;
    if (diff < 1e-14) break;
  }
  const aw = a.map((r) => r.reduce((s, v, k) => s + v * w[k], 0));
  const lambdaMax = aw.reduce((s, v, i) => s + v / w[i], 0) / n;
  return { w, lambdaMax };
}

export function ahpPairwise(j: PairJudgement[]): WeightResult {
  const matrix = buildMatrix(j);
  const { w, lambdaMax } = principalEigen(matrix);
  const n = CRITERIA.length;
  const ci = (lambdaMax - n) / (n - 1);
  const cr = ci / RI4;
  const crClean = Math.abs(cr) < 1e-12 ? 0 : cr;
  const errors = crClean > 0.1 ? ['ahp.inconsistent'] : [];
  const details: AhpDetails = { matrix, weights: w, lambdaMax, ci: Math.abs(ci) < 1e-12 ? 0 : ci, cr: crClean };
  return {
    method: 'ahp',
    variant: 'pairwise',
    weights: errors.length ? null : { heat: w[0], park: w[1], vuln: w[2], green: w[3] },
    errors,
    details,
  };
}

/** Existing (literature / expert) AHP weights entered as percentages. */
export function ahpExisting(pct: Record<string, string>, ref: LiteratureRef): WeightResult {
  const errors: string[] = [];
  const vals: Partial<Weights> = {};
  for (const c of CRITERIA) {
    const raw = (pct[c] ?? '').toString().trim().replace(',', '.');
    if (raw === '') {
      errors.push(`ahp.missing:${c}`);
      continue;
    }
    const v = Number(raw);
    if (!Number.isFinite(v)) errors.push(`ahp.nan:${c}`);
    else if (v < 0) errors.push(`ahp.negative:${c}`);
    else vals[c] = v;
  }
  const total = CRITERIA.reduce((s, c) => s + (vals[c] ?? 0), 0);
  if (errors.length === 0 && Math.abs(total - 100) > 0.1) errors.push('ahp.sum');
  return {
    method: 'ahp',
    variant: 'existing',
    weights: errors.length
      ? null
      : { heat: vals.heat! / 100, park: vals.park! / 100, vuln: vals.vuln! / 100, green: vals.green! / 100 },
    errors,
    details: { totalPct: total },
    reference: ref,
  };
}
