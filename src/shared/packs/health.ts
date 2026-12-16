export interface ConditionSpec {
  id: string;
  kind: 'mental' | 'physical' | 'addiction';
  name: string;
  rates: [number, number, number];
  female?: number;
  severity?: [number, number];
  line: string;
}
export interface HealthRules {
  conditions: ConditionSpec[];
  campMental: number;
  campAddiction: number;
  lossChance: number;
  evictionChance: number;
}
