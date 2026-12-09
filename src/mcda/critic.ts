import { CRITERIA, type District, type WeightResult } from '../types';
import { column, decisionMatrix, pearson, std } from './matrix';

export interface CriticDetails {
  sigma: number[];
  corr: number[][];
  info: number[];
  weights: number[];
}

/** CRITIC: Cj = sigma_j * sum_k (1 - r_jk), wj = Cj / sum C. */
export function criticWeights(ds: District[]): WeightResult {
  const m = decisionMatrix(ds);
  const cols = CRITERIA.map((_, j) => column(m, j));
  const sigma = cols.map(std);
  const errors: string[] = [];
  sigma.forEach((s, j) => {
    if (!(s > 0)) errors.push(`critic.constant:${CRITERIA[j]}`);
  });
  const corr = cols.map((a, j) => cols.map((b, k) => (j === k ? 1 : pearson(a, b))));
  if (corr.some((r) => r.some((v) => !Number.isFinite(v)))) errors.push('critic.undefinedCorr');
  const info = sigma.map((s, j) => s * corr[j].reduce((acc, r, k) => acc + (k === j ? 0 : 1 - r), 0));
  const total = info.reduce((a, b) => a + b, 0);
  if (!(total > 0) && errors.length === 0) errors.push('critic.zeroInfo');
  const weights = errors.length ? [] : info.map((c) => c / total);
  const details: CriticDetails = { sigma, corr, info, weights };
  return {
    method: 'critic',
    weights: errors.length ? null : { heat: weights[0], park: weights[1], vuln: weights[2], green: weights[3] },
    errors,
    details,
  };
}
