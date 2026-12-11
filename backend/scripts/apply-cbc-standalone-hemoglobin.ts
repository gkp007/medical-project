import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

const path = process.argv.find(arg => arg.endsWith('.json')); if (!path) throw new Error('Provide Labsmart export');
const catalog = JSON.parse(readFileSync(path, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const field = catalog.tests.find((test: any) => test.id === '6228839')?.parameters?.find((item: any) => item.id === '9446570' && item.name === 'Hemoglobin');
const source = field?.normalValue?.ranges;
if (field?.rowCells?.[3] !== 'g/dl' || field?.normalValue?.type !== 'numeric_range' || source?.length !== 3 || source[0].sex !== 'any' || source[0].minimumAge !== '0' || source[0].maximumAge !== '21' || source[0].minimumAgeUnit !== 'years' || source[0].maximumAgeUnit !== 'days' || source[0].lower !== '17' || source[0].upper !== '21' || source[0].display !== '17 - 21' || source[0].displayOverride || source.slice(1).some((r: any, i: number) => r.sex !== ['M', 'F'][i] || r.minimumAge !== '21' || r.minimumAgeUnit !== 'days' || r.maximumAge !== '120' || r.maximumAgeUnit !== 'years' || r.lower !== ['13', '12'][i] || r.upper !== ['17', '15'][i] || r.display !== ['13 - 17', '12 - 15'][i] || r.displayOverride)) throw new Error('Labsmart hemoglobin source changed');
const adult = ['male', 'female'].map(sex => {
  const rows = workbook.rows.filter((row: any) => row.sheet === 'CBC & Haematology' && row.name === `Haemoglobin (adult ${sex})`);
  const row = rows[0];
  if (rows.length !== 1 || row.reference !== (sex === 'male' ? '13.5–17.5' : '12.0–15.5') || row.unit !== 'g/dL' || !row.population.toLowerCase().includes(sex)) throw new Error('Workbook hemoglobin source changed');
  return row;
});
const metadata = (minAgeUnit: string, maxAgeUnit: string, displayRange: string, extra: any) => JSON.stringify({ selectType: 'numeric_range', minAgeUnit, maxAgeUnit, displayRange, ...extra });
const ranges = [
  { gender: 'Any', minAge: 0, maxAge: 21, lowerBound: 17, upperBound: 21, textualNormal: metadata('Years', 'Days', '17 - 21', { source: 'Labsmart test account', sourceField: field.id, sourceUnit: 'g/dl' }) },
  ...source.slice(1).map((r: any, i: number) => ({ gender: ['Male', 'Female'][i], minAge: 21, maxAge: 18, lowerBound: Number(r.lower), upperBound: Number(r.upper), textualNormal: metadata('Days', 'Years', r.display, { source: 'Labsmart test account', sourceField: field.id, sourceUnit: 'g/dl' }) })),
  ...adult.map((row: any, i: number) => ({ gender: ['Male', 'Female'][i], minAge: 18, maxAge: 1000, lowerBound: [13.5, 12][i], upperBound: [17.5, 15.5][i], textualNormal: metadata('Years', 'Years', row.reference, { sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceUnit: row.unit, sourcePopulation: row.population, sourceNote: row.notes, ...(i === 1 ? { clinicalContext: 'non_pregnant' } : {}) }) })),
];
const apply = process.argv.includes('--apply'), connection = process.env.DATABASE_URL || '', schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  const test = await db.investigation.findUnique({ where: { code: 'LS_6228839' }, include: { parameters: { include: { ranges: true } } } });
  const params = test?.parameters.filter(p => p.name === 'Hemoglobin' && p.unit === 'g/dl') || [];
  if (params.length !== 1) throw new Error('Standalone hemoglobin identity or unit mismatch');
  const parameterId = params[0].id; let applied = 0, skipped = 0;
  if (apply) await db.$transaction(async tx => {
    const p = await tx.testParameter.findUnique({ where: { id: parameterId }, include: { investigation: true, ranges: true } });
    if (!p || p.investigation.code !== 'LS_6228839' || p.name !== 'Hemoglobin' || p.unit !== 'g/dl') throw new Error('Standalone hemoglobin target changed');
    if (p.ranges.length) { skipped = 1; return; }
    await tx.parameterRange.createMany({ data: ranges.map(range => ({ ...range, parameterId })) }); applied = 1;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', applied, skipped, existing: params[0].ranges.length, ranges: ranges.length }));
} finally { await db.$disconnect(); }
