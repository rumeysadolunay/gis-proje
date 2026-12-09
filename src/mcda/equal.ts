import type { WeightResult } from '../types';

export function equalWeights(): WeightResult {
  return { method: 'equal', weights: { heat: 0.25, park: 0.25, vuln: 0.25, green: 0.25 }, errors: [] };
}
