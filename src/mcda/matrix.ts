import { CRITERIA, NORM_FIELD, type District } from '../types';

/** 39 x 4 decision matrix in criterion order heat, park, vuln, green. */
export function decisionMatrix(ds: District[]): number[][] {
  return ds.map((d) => CRITERIA.map((c) => d[NORM_FIELD[c]] as number));
}

export function column(m: number[][], j: number): number[] {
  return m.map((r) => r[j]);
}

export function mean(a: number[]): number {
  return a.reduce((s, v) => s + v, 0) / a.length;
}

/** Population standard deviation (divides by n). */
export function std(a: number[]): number {
  const mu = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - mu) ** 2, 0) / a.length);
}

/** Pearson correlation; returns NaN when either series is constant. */
export function pearson(a: number[], b: number[]): number {
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  if (da === 0 || db === 0) return NaN;
  return num / Math.sqrt(da * db);
}
