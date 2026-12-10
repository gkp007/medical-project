/**
 * Biological Reference Range Evaluator
 * Evaluates test result values against age- and gender-specific normal bounds.
 */

export type ClinicalFlag = 'UNSPECIFIED' | 'NORMAL' | 'LOW' | 'HIGH' | 'CRITICAL_LOW' | 'CRITICAL_HIGH';
export type PregnancyContext = 'pregnant' | 'non_pregnant';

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
    return candidates.find(r => !['all', 'any'].includes((r.gender || 'Any').toLowerCase())) || candidates[0];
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
    if (typeof value === 'string' && (!value.trim() || !Number.isFinite(Number(value)))) {
      const reference = selected?.displayRange || (selected ? `${selected.lowerBound} - ${selected.upperBound}` : 'Not specified');
      return { flag: 'UNSPECIFIED', isAbnormal: false, isPanicCritical: false, referenceIntervalText: reference };
    }

    const numericValue = typeof value === 'number' ? value : Number(value);

    if (!Number.isFinite(numericValue)) {
      return { flag: 'UNSPECIFIED', isAbnormal: false, isPanicCritical: false, referenceIntervalText: selected?.displayRange || 'Not specified' };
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
