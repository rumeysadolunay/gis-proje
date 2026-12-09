import { pearson } from './matrix';

/** Average (fractional) ranks, rank 1 = highest value. */
export function averageRanks(values: number[]): number[] {
  const idx = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const ranks = new Array(values.length);
  let k = 0;
  while (k < idx.length) {
    let e = k;
    while (e + 1 < idx.length && idx[e + 1].v === idx[k].v) e++;
    const r = (k + e) / 2 + 1;
    for (let t = k; t <= e; t++) ranks[idx[t].i] = r;
    k = e + 1;
  }
  return ranks;
}

/** Spearman rho = Pearson correlation of average ranks (correct with ties). */
export function spearman(a: number[], b: number[]): number {
  return pearson(averageRanks(a), averageRanks(b));
}
