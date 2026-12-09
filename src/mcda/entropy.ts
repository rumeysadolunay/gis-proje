import { CRITERIA, type District, type WeightResult } from '../types';
import { column, decisionMatrix } from './matrix';

export interface EntropyDetails {
  sums: number[];
  entropy: number[];
  diversification: number[];
  weights: number[];
}

/**
 * Entropy weighting on the existing normalized matrix.
 * p_ij = x_ij / sum_i x_ij ; e_j = -(1/ln m) sum p ln p (0 ln 0 = 0) ;
 * d_j = 1 - e_j ; w_j = d_j / sum d.
 */
export function entropyWeights(ds: District[]): WeightResult {
  const m = decisionMatrix(ds);
  const rows = m.length;
  const errors: string[] = [];
  const k = 1 / Math.log(rows);
  const sums: number[] = [];
  const entropy: number[] = [];
  CRITERIA.forEach((c, j) => {
    const col = column(m, j);
    const s = col.reduce((a, b) => a + b, 0);
    sums.push(s);
    if (!(s > 0)) {
      errors.push(`entropy.zeroColumn:${c}`);
      entropy.push(NaN);
      return;
    }
    let h = 0;
    for (const x of col) {
      const p = x / s;
      if (p > 0) h += p * Math.log(p);
    }
    entropy.push(-k * h);
  });
  // clean floating-point noise around e = 1 (no diversification)
  const diversification = entropy.map((e) => (Math.abs(1 - e) < 1e-12 ? 0 : 1 - e));
  const total = diversification.reduce((a, b) => a + b, 0);
  if (errors.length === 0 && !(total > 1e-12)) errors.push('entropy.zeroDiv');
  const weights = errors.length ? [] : diversification.map((d) => d / total);
  const details: EntropyDetails = { sums, entropy, diversification, weights };
  return {
    method: 'entropy',
    weights: errors.length ? null : { heat: weights[0], park: weights[1], vuln: weights[2], green: weights[3] },
    errors,
    details,
  };
}
