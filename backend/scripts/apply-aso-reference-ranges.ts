import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

const sourcePath = process.argv.find(arg => arg.endsWith('.json'));
if (!sourcePath) throw new Error('Provide the Labsmart catalog export');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const rows = workbook.rows.filter((row: any) => row.sheet === 'Serology & Infection' && row.row === 13 && row.name === 'ASO titre');
const row = rows[0];
if (rows.length !== 1 || row.reference !== 'Lab-specific; often <200' || row.unit !== 'IU/mL' || row.population !== 'Adults' || row.notes !== 'Age/population-specific') throw new Error('ASO workbook source changed');
const fields = source.tests.filter((test: any) => test.id === '6228882').flatMap((test: any) => test.parameters.filter((field: any) => field.id === '9446638' && field.name.trim() === 'Antistreptolysin O, ASO Titer'));
const field = fields[0];
const expected = [ ['0','12','150'], ['12','120','200'] ];
if (fields.length !== 1 || field.rowCells?.[0] !== 'IU/mL' || field.normalValue?.type !== 'numeric_range' || field.normalValue.ranges.length !== expected.length || expected.some(([min, max, upper], i) => {
  const range = field.normalValue.ranges[i];
  return range.sex !== 'any' || range.minimumAge !== min || range.maximumAge !== max || range.minimumAgeUnit !== 'years' || range.maximumAgeUnit !== 'years' || range.lower !== '0' || range.upper !== upper || range.display !== `< ${upper}` || range.displayOverride !== `< ${upper}`;
})) throw new Error('ASO Labsmart source changed');
const metadata = (displayRange: string, sourceInfo: Record<string, unknown>) => JSON.stringify({ selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange, lowerOperator: 'none', upperOperator: 'lt', ...sourceInfo });
const sourceInfo = { source: 'Labsmart test account', sourceField: field.id, sourceUnit: 'IU/mL' };
const ranges = [
  { minAge: 0, maxAge: 12, lowerBound: 0, upperBound: 150, textualNormal: metadata('< 150', sourceInfo) },
  { minAge: 12, maxAge: 18, lowerBound: 0, upperBound: 200, textualNormal: metadata('< 200', sourceInfo) },
  { minAge: 18, maxAge: 1000, lowerBound: 0, upperBound: 200, textualNormal: metadata(row.reference, { sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceReference: row.reference, sourceUnit: row.unit, sourcePopulation: row.population, sourceSpecimen: row.specimen, sourceNote: row.notes, corroboratingLabsmartField: field.id }) },
];
const apply = process.argv.includes('--apply'), connection = process.env.DATABASE_URL || '';
const schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  const test = await db.investigation.findUnique({ where: { code: 'LS_6228882' }, include: { parameters: { include: { ranges: true } } } });
  const params = test?.parameters.filter(parameter => parameter.name === 'Antistreptolysin O, ASO Titer') || [];
  if (params.length !== 1) throw new Error('ASO target identity mismatch');
  const target = params[0];
  let applied = 0, skipped = 0;
  if (apply) await db.$transaction(async tx => {
    const current = await tx.testParameter.findUnique({ where: { id: target.id }, include: { investigation: true, ranges: true } });
    if (!current || current.investigation.code !== 'LS_6228882' || current.name !== target.name) throw new Error('ASO target changed');
    if (current.ranges.length) { skipped++; return; }
    if (current.unit !== 'Index') throw new Error('ASO unit changed');
    await tx.testParameter.update({ where: { id: current.id }, data: { unit: 'IU/mL', ranges: { create: ranges.map(range => ({ ...range, gender: 'Any' })) } } });
    applied++;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', applied, skipped, target: { id: target.id, unit: target.unit, existing: target.ranges.length }, ranges }));
} finally { await db.$disconnect(); }
