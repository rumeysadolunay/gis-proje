export type CriterionKey = 'heat' | 'park' | 'vuln' | 'green';
export const CRITERIA: CriterionKey[] = ['heat', 'park', 'vuln', 'green'];
export const NORM_FIELD: Record<CriterionKey, keyof District> = {
  heat: 'norm_heat',
  park: 'norm_park',
  vuln: 'norm_vuln',
  green: 'norm_green',
};
export const CRITERION_COLOR: Record<CriterionKey, string> = {
  heat: '#C44343',
  park: '#E89B50',
  vuln: '#8D78B7',
  green: '#3F8A5A',
};

/** One row of the completed district database (values used as supplied). */
export interface District {
  district_id: number;
  district_name: string;
  pop_tuik_2025: number;
  green_per_capita: number;
  park_def_pop_tuik: number;
  park_def_pct: number;
  hot_pop_tuik: number;
  hot_pct_temp: number;
  vulnerable_pop: number;
  vulnerable_pop_pct: number;
  norm_heat: number;
  norm_park: number;
  norm_vuln: number;
  norm_green: number;
}

export type Weights = Record<CriterionKey, number>;

export type MethodId = 'ahp' | 'critic' | 'entropy' | 'equal';

export interface LiteratureRef {
  title: string;
  doi: string;
  authorYear: string;
  expert: string;
}

/** Result of a weighting method. `weights` is null when the method is not valid. */
export interface WeightResult {
  method: MethodId;
  variant?: 'existing' | 'pairwise';
  weights: Weights | null;
  errors: string[];
  details?: unknown;
  reference?: LiteratureRef;
}

export interface ScoredDistrict {
  id: number;
  name: string;
  score: number;
  rank: number;
  cls: number; // 0..4
}

export interface Scenario {
  label: string;
  method: MethodId;
  variant?: 'existing' | 'pairwise';
  weights: Weights;
  scored: ScoredDistrict[];
  reference?: LiteratureRef;
  savedAt: string;
}
