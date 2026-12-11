/**
 * Biological Reference Range Evaluator
 * Evaluates test result values against age- and gender-specific normal bounds.
 */

export type ClinicalFlag = 'UNSPECIFIED' | 'NORMAL' | 'LOW' | 'HIGH' | 'CRITICAL_LOW' | 'CRITICAL_HIGH';
export type PregnancyContext = 'pregnant' | 'non_pregnant';

/** Parse a complete numeric result, allowing correctly grouped thousands. */
export function parseNumericResult(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const normalized = /^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replace(/,/g, '') : text;
  if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatPatientAge(patient: { age?: number | null; ageUnit?: string | null; ageYears?: number | null; ageMonths?: number | null; ageDays?: number | null }): string {
  const parts = [[patient.ageYears, 'years'], [patient.ageMonths, 'months'], [patient.ageDays, 'days']] as const;
  const present = parts.filter(([value]) => typeof value === 'number' && value > 0).map(([value, unit]) => `${value} ${unit}`);
  if (present.length) return present.join(' ');
  return patient.age == null ? '' : `${patient.age} ${patient.ageUnit || 'Years'}`;
}

/** Convert recorded age components to the same approximate day scale as range boundaries. */
export function patientAgeForEvaluation(patient: { age: number; ageUnit?: string | null; ageYears?: number | null; ageMonths?: number | null; ageDays?: number | null }): { age: number; unit: string } {
  const years = patient.ageYears ?? 0, months = patient.ageMonths ?? 0, days = patient.ageDays ?? 0;
  if (years || months || days) return { age: Math.round(years * 365 + months * 30.417 + days), unit: 'Days' };
  return { age: patient.age, unit: patient.ageUnit || 'Years' };
}

export interface EvaluationRange {
  minAge: number;
  minAgeUnit?: string; // 'Years' | 'Days' | 'Months'
  maxAge: number;
  maxAgeUnit?: string; // 'Years' | 'Days' | 'Months'
  gender: string; // 'All' | 'Any' | 'Male' | 'Female' | 'Other'
  lowerBound: number;
  upperBound: number;
  lowerOperator?: 'none' | 'gt' | 'gte';
  upperOperator?: 'none' | 'lt' | 'lte';
  clinicalContext?: string;
  selectType?: string;
  displayRange?: string; // e.g. "12 - 15", "< 2", "17 - 23"
  referenceOnly?: boolean;
  criticalLow?: number;
  criticalHigh?: number;
  textualNormal?: string;
}

export interface RangeEvaluationResult {
  flag: ClinicalFlag;
  isAbnormal: boolean;
  isPanicCritical: boolean;
  referenceIntervalText: string;
}

export class BiologicalRangeEvaluator {
  /**
   * Helper to convert age with unit to days for precise matching
   */
  private static toDays(age: number, unit?: string): number {
    const u = (unit || 'years').toLowerCase();
    if (u === 'days' || u === 'day') return age;
    if (u === 'months' || u === 'month') return Math.round(age * 30.417);
    return Math.round(age * 365);
  }

  static matchRange(ranges: EvaluationRange[], age: number, gender: string, unit = 'Years', context?: PregnancyContext): EvaluationRange | undefined {
    if (!Number.isFinite(age) || age < 0) return undefined;
    const days = this.toDays(age, unit);
    const sex = (gender || '').toLowerCase();
    const matches = ranges.filter(r => {
      const g = (r.gender || 'Any').toLowerCase();
      const sameSex = g === sex || (g === 'm' && sex === 'male') || (g === 'male' && sex === 'm') || (g === 'f' && sex === 'female') || (g === 'female' && sex === 'f');
      return days >= this.toDays(r.minAge, r.minAgeUnit) && days < this.toDays(r.maxAge, r.maxAgeUnit) && (g === 'all' || g === 'any' || sameSex);
    });
    if (!context && matches.some(r => r.clinicalContext && r.clinicalContext !== 'any')) return undefined;
    const applicable = matches.filter(r => !r.clinicalContext || r.clinicalContext === 'any' || r.clinicalContext === context);
    const exact = context ? applicable.filter(r => r.clinicalContext === context) : [];
    const candidates = exact.length ? exact : applicable;
    const sexSpecific = candidates.filter(r => !['all', 'any'].includes((r.gender || 'Any').toLowerCase()));
    const best = sexSpecific.length ? sexSpecific : candidates;
    // Overlapping rules of equal specificity are ambiguous. Do not silently
    // choose a clinically different interval based on database row order.
    return best.length === 1 ? best[0] : undefined;
  }

  /**
   * Matches patient demographics to appropriate biological range and evaluates value
   */
  static evaluate(
    value: number | string,
    ranges: EvaluationRange[],
    patientAge: number,
    patientGender: string,
    patientAgeUnit: string = 'Years',
    context?: PregnancyContext
  ): RangeEvaluationResult {
    if (ranges.length === 0) return { flag: 'UNSPECIFIED', isAbnormal: false, isPanicCritical: false, referenceIntervalText: 'Not specified' };
    const selected = this.matchRange(ranges, patientAge, patientGender, patientAgeUnit, context);
    if (selected?.referenceOnly) return { flag: 'UNSPECIFIED', isAbnormal: false, isPanicCritical: false, referenceIntervalText: selected.displayRange || 'Not specified' };
    if (selected?.selectType === 'text' || selected?.textualNormal) {
      const reference = selected.textualNormal || selected.displayRange || 'Not specified';
      const actual = String(value ?? '').trim().toLowerCase();
      const expected = reference.trim().toLowerCase();
      if (!actual) return { flag: 'UNSPECIFIED', isAbnormal: false, isPanicCritical: false, referenceIntervalText: reference };
      if (actual === expected) return { flag: 'NORMAL', isAbnormal: false, isPanicCritical: false, referenceIntervalText: reference };
      const abnormalPairs: Record<string, string[]> = { 'negative': ['positive'], 'non-reactive': ['reactive'], 'non reactive': ['reactive'], 'absent': ['present'] };
      const abnormal = abnormalPairs[expected]?.includes(actual) || false;
      return { flag: abnormal ? 'HIGH' : 'UNSPECIFIED', isAbnormal: abnormal, isPanicCritical: false, referenceIntervalText: reference };
    }
    const numericValue = parseNumericResult(value);
    if (numericValue === null) {
      const reference = selected?.displayRange || (selected ? `${selected.lowerBound} - ${selected.upperBound}` : 'Not specified');
      return { flag: 'UNSPECIFIED', isAbnormal: false, isPanicCritical: false, referenceIntervalText: reference };
    }

    const matchedRange = selected;

    if (!matchedRange) {
      return {
        flag: 'UNSPECIFIED',
        isAbnormal: false,
        isPanicCritical: false,
        referenceIntervalText: 'Not specified'
      };
    }

    const { lowerBound, upperBound, criticalLow, criticalHigh, displayRange } = matchedRange;
    const referenceIntervalText = displayRange && displayRange.trim() ? displayRange.trim() : `${lowerBound} - ${upperBound}`;

    // Critical panic thresholds
    if (criticalLow !== undefined && numericValue <= criticalLow) {
      return { flag: 'CRITICAL_LOW', isAbnormal: true, isPanicCritical: true, referenceIntervalText };
    }
    if (criticalHigh !== undefined && numericValue >= criticalHigh) {
      return { flag: 'CRITICAL_HIGH', isAbnormal: true, isPanicCritical: true, referenceIntervalText };
    }

    // Standard abnormal bounds
    if ((matchedRange.lowerOperator || 'gte') !== 'none' && (numericValue < lowerBound || (matchedRange.lowerOperator === 'gt' && numericValue === lowerBound))) {
      return { flag: 'LOW', isAbnormal: true, isPanicCritical: false, referenceIntervalText };
    }
    if ((matchedRange.upperOperator || 'lte') !== 'none' && (numericValue > upperBound || (matchedRange.upperOperator === 'lt' && numericValue === upperBound))) {
      return { flag: 'HIGH', isAbnormal: true, isPanicCritical: false, referenceIntervalText };
    }

    return {
      flag: 'NORMAL',
      isAbnormal: false,
      isPanicCritical: false,
      referenceIntervalText
    };
  }
}
