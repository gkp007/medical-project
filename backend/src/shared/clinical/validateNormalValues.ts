import { BadRequestError } from '../../core/errors/AppError.js';

/** Validate demographics and numeric comparisons before storing a reference. */
export function validateNormalValues(data: any): any[] {
  if (!['text', 'numeric_range'].includes(data?.selectType)) throw new BadRequestError('Invalid normal value type');
  if (data.selectType === 'text' && (typeof data.textualNormal !== 'string' || !data.textualNormal.trim())) throw new BadRequestError('Enter a normal text value');
  const ranges = data.selectType === 'numeric_range' ? data.ranges : [];
  if (data.selectType === 'numeric_range' && (!Array.isArray(ranges) || !ranges.length)) throw new BadRequestError('Add at least one range');
  const days = (v: number, unit: string) => v * (unit === 'Days' ? 1 : unit === 'Months' ? 30.417 : 365);
  for (const r of ranges) {
    if (!r || !['none', 'gt', 'gte'].includes(r.lowerOperator || 'gte') || !['none', 'lt', 'lte'].includes(r.upperOperator || 'lte') || (r.lowerOperator === 'none' && r.upperOperator === 'none') || !['any', 'non_pregnant', 'pregnant'].includes(r.clinicalContext || 'any') || !['Any', 'All', 'Male', 'Female', 'Other'].includes(r.gender) || !['Days', 'Months', 'Years'].includes(r.minAgeUnit) || !['Days', 'Months', 'Years'].includes(r.maxAgeUnit) || [r.minAge, r.maxAge, r.lowerBound, r.upperBound].some((v: unknown) => v === '' || v === null || v === undefined || !Number.isFinite(Number(v))) || !Number.isInteger(Number(r.minAge)) || !Number.isInteger(Number(r.maxAge)) || Number(r.minAge) < 0 || days(Number(r.minAge), r.minAgeUnit) >= days(Number(r.maxAge), r.maxAgeUnit) || (r.lowerOperator !== 'none' && r.upperOperator !== 'none' && Number(r.lowerBound) > Number(r.upperBound))) throw new BadRequestError('Invalid age or numeric bounds in normal range');
    if ([r.panicLower, r.panicUpper].some(v => v != null && (typeof v !== 'number' || !Number.isFinite(v))) || (r.panicLower != null && r.panicUpper != null && r.panicLower > r.panicUpper)) throw new BadRequestError('Invalid critical thresholds in normal range');
  }
  for (let i = 0; i < ranges.length; i++) for (let j = i + 1; j < ranges.length; j++) {
    const a = ranges[i], b = ranges[j];
    const sameSex = a.gender === b.gender || (['Any', 'All'].includes(a.gender) && ['Any', 'All'].includes(b.gender));
    const sameContext = (a.clinicalContext || 'any') === (b.clinicalContext || 'any');
    if (sameSex && sameContext && days(Number(a.minAge), a.minAgeUnit) < days(Number(b.maxAge), b.maxAgeUnit) && days(Number(b.minAge), b.minAgeUnit) < days(Number(a.maxAge), a.maxAgeUnit)) throw new BadRequestError('Ranges for the same sex cannot overlap');
  }
  return ranges;
}
