import { Prisma, PrismaClient } from '@prisma/client';

type SourceRow = { sheet: string; row: number; name: string; reference: string; unit?: string; specimen?: string; population?: string; notes?: string };
type Range = { gender: string; minAge: number; maxAge: number; lowerBound: number; upperBound: number; textualNormal: string };
type Group = { parameterId: string; code: string; parameter: string; unit: string; ranges: Range[] };

/** Build a complete import plan from staged data, rechecking every value against the workbook. */
export function buildWorkbookRangePlan(workbook: { rows: SourceRow[] }, intervals: any, limits: any): Group[] {
  const groups = new Map<string, Group>();
  function source(sheet: string, row: number): SourceRow {
    const found = workbook.rows.filter(x => x.sheet === sheet && x.row === row);
    if (found.length !== 1) throw new Error(`Workbook row is missing or ambiguous: ${sheet}/${row}`);
    return found[0];
  }
  function add(item: any, row: SourceRow, lower: number, upper: number, metadata: Record<string, unknown>, gender: string) {
    if (!item.parameterId || !item.code || !item.parameter || !item.unit || !['Any', 'Male', 'Female'].includes(gender)) throw new Error('Invalid staged parameter identity or sex');
    const population = `${row.name} ${row.population || ''}`;
    const expectedGender = /\bfemale\b/i.test(population) ? 'Female' : /\bmale\b/i.test(population) ? 'Male' : 'Any';
    if (gender !== expectedGender) throw new Error(`Staged sex differs from workbook: ${row.name}`);
    const group: Group = groups.get(item.parameterId) || { parameterId: item.parameterId, code: item.code, parameter: item.parameter, unit: item.unit, ranges: [] };
    if (group.code !== item.code || group.parameter !== item.parameter || group.unit !== item.unit) throw new Error('Inconsistent staged parameter identity');
    if (group.ranges.some(r => r.gender === gender)) throw new Error(`Duplicate staged population: ${item.code}/${gender}`);
    group.ranges.push({ gender, minAge: 18, maxAge: 1000, lowerBound: lower, upperBound: upper, textualNormal: JSON.stringify({ selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceName: row.name, sourceReference: row.reference, sourceUnit: row.unit || '', sourceSpecimen: row.specimen || '', sourcePopulation: row.population || '', sourceNote: row.notes || '', ...metadata }) });
    groups.set(item.parameterId, group);
  }
  for (const item of intervals.plan) {
    if (item.status !== 'staged' || item.existingRanges !== 0) continue;
    if (!Array.isArray(item.ranges) || !item.ranges.length) throw new Error(`No staged intervals: ${item.code}`);
    for (const range of item.ranges) {
      const row = source(range.sourceSheet, range.sourceRow);
      const match = String(row.reference).match(/^\s*(?:(?:Approx\.|Calculated; commonly)\s*)?(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*$/i);
      const factor = range.conversionFactor;
      if (!match || ![1, 0.01, 10].includes(factor) || row.reference !== range.sourceReference || row.unit !== range.sourceUnit) throw new Error(`Invalid workbook interval: ${row.name}`);
      const srcUnit = String(row.unit || '').toLowerCase(), destUnit = String(item.unit).toLowerCase();
      const sameUnit = factor === 1 && srcUnit === destUnit;
      const exactConversion = (item.code === 'LS_6228741' && factor === 1 && srcUnit === 'mm/hr' && destUnit === 'mm for 1st hour') || (item.code === 'LS_6228946' && factor === 0.01 && srcUnit === 'ng/dl' && destUnit === 'ng/ml') || (item.code === 'LS_6228947' && factor === 10 && srcUnit === 'µg/dl' && destUnit === 'ng/ml');
      if (!sameUnit && !exactConversion) throw new Error(`Unrecognized unit conversion: ${row.name}`);
      const lower = Number((Number(match[1]) * factor).toPrecision(12)), upper = Number((Number(match[2]) * factor).toPrecision(12));
      const expectedContext = /non-pregnant/i.test(`${row.name} ${row.population || ''}`) ? 'non_pregnant' : 'any';
      const expectedDisplay = factor === 1 && /^\s*(?:Approx\.|Calculated; commonly)/i.test(row.reference) ? row.reference : `${lower} - ${upper}`;
      if (lower !== range.lowerBound || upper !== range.upperBound || lower > upper || range.minAge !== 18 || range.maxAge !== 1000 || range.clinicalContext !== expectedContext || range.displayRange !== expectedDisplay) throw new Error(`Staged interval differs from workbook: ${row.name}`);
      add(item, row, lower, upper, { displayRange: range.displayRange, clinicalContext: expectedContext, conversionFactor: factor }, range.gender);
    }
  }
  for (const item of limits.plan) {
    if (item.existingRanges !== 0) continue;
    const row = source(item.sourceSheet, item.sourceRow);
    const match = String(row.reference).match(/^\s*(<=|>=|<|>|≤|≥)\s*(\d+(?:\.\d+)?)\s*$/);
    if (!match || String(row.unit || '').toLowerCase() !== String(item.unit).toLowerCase()) throw new Error(`Invalid workbook decision limit: ${row.name}`);
    const value = Number(match[2]);
    const isUpper = ['<', '<=', '≤'].includes(match[1]);
    const lower = isUpper ? 0 : value, upper = isUpper ? value : 0;
    const lowerOperator = isUpper ? 'none' : match[1] === '>' ? 'gt' : 'gte';
    const upperOperator = isUpper ? (match[1] === '<' ? 'lt' : 'lte') : 'none';
    if (item.minAge !== 18 || item.maxAge !== 1000 || item.lowerBound !== lower || item.upperBound !== upper || item.lowerOperator !== lowerOperator || item.upperOperator !== upperOperator || item.displayRange !== row.reference) throw new Error(`Staged decision limit differs from workbook: ${row.name}`);
    add(item, row, lower, upper, { displayRange: row.reference, lowerOperator, upperOperator, clinicalContext: 'any' }, item.gender);
  }
  return [...groups.values()];
}

/** Applies the complete plan in one serializable transaction, preserving existing values. */
export async function applyWorkbookRangePlan(db: PrismaClient, plan: Group[]) {
  return db.$transaction(async tx => {
    const applied: string[] = [], skipped: string[] = [];
    for (const item of plan) {
      const p = await tx.testParameter.findUnique({ where: { id: item.parameterId }, include: { investigation: { select: { code: true } }, ranges: true } });
      if (!p || p.investigation.code !== item.code || p.name !== item.parameter || p.unit !== item.unit) throw new Error(`Parameter identity or unit changed: ${item.code}/${item.parameter}`);
      if (p.ranges.length) { skipped.push(item.parameterId); continue; }
      await tx.parameterRange.createMany({ data: item.ranges.map(range => ({ ...range, parameterId: p.id })) });
      applied.push(item.parameterId);
    }
    return { applied, skipped };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 });
}

/** Read-only reconciliation; apply repeats these checks inside its transaction. */
export async function inspectWorkbookRangePlan(db: PrismaClient, plan: Group[]) {
  const parameters = await db.testParameter.findMany({ where: { id: { in: plan.map(p => p.parameterId) } }, include: { investigation: { select: { code: true } }, _count: { select: { ranges: true } } } });
  const byId = new Map(parameters.map(p => [p.id, p]));
  return plan.map(item => {
    const p = byId.get(item.parameterId);
    const status = !p || p.investigation.code !== item.code || p.name !== item.parameter || p.unit !== item.unit ? 'identity-or-unit-mismatch' : p._count.ranges ? 'existing-range-preserved' : 'ready';
    return { code: item.code, parameterId: item.parameterId, parameter: item.parameter, unit: item.unit, status, existingRanges: p?._count.ranges ?? null, stagedRanges: item.ranges.length };
  });
}
