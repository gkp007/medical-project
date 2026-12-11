import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

const sourcePath = process.argv.find(arg => arg.endsWith('.json'));
if (!sourcePath) throw new Error('Provide the Labsmart catalog export');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const rows = workbook.rows.filter((row: any) => row.sheet === 'CBC & Haematology' && row.name === 'Absolute monocyte count');
const row = rows[0];
if (rows.length !== 1 || row.reference !== '0.2–0.8' || row.unit !== '×10^3/µL' || row.population !== 'Adults' || row.notes !== 'Approximate') throw new Error('Workbook monocyte source changed');
const fields = source.tests.find((test: any) => test.id === '6228740')?.parameters?.filter((field: any) => field.id === '9446450' && field.name === 'Basophils') || [];
const field = fields[0], range = field?.normalValue?.ranges?.[0];
if (fields.length !== 1 || field.rowCells?.[3] !== 'x10^3/μL' || field.normalValue?.type !== 'numeric_range' || field.normalValue.ranges.length !== 1 || range.sex !== 'any' || range.minimumAge !== '0' || range.maximumAge !== '120' || range.minimumAgeUnit !== 'years' || range.maximumAgeUnit !== 'years' || range.lower !== '0.02' || range.upper !== '0.1' || range.display !== '0.02 - 0.1' || range.displayOverride) throw new Error('Labsmart basophil source changed');
const plan = [
  { name: 'Absolute Monocyte Count', low: 200, high: 800, minAge: 18, maxAge: 1000, metadata: { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange: 'Approx. 200 - 800', sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceReference: row.reference, sourceUnit: row.unit, sourceNote: row.notes, conversionFactor: 1000 } },
  { name: 'Absolute Basophil Count', low: 20, high: 100, minAge: 0, maxAge: 120, metadata: { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange: '20 - 100', source: 'Labsmart test account', sourceField: field.id, sourceUnit: field.rowCells[3], conversionFactor: 1000 } },
];
const apply = process.argv.includes('--apply');
const connection = process.env.DATABASE_URL || '';
const schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  const test = await db.investigation.findUnique({ where: { code: 'LS_6228740' }, include: { parameters: { include: { ranges: true } } } });
  if (!test) throw new Error('Absolute differential test not found');
  const targets = plan.map(item => {
    const parameters = test.parameters.filter(parameter => parameter.name === item.name && parameter.unit === '/cumm');
    if (parameters.length !== 1) throw new Error(`Identity or unit mismatch: ${item.name}`);
    return { ...item, parameterId: parameters[0].id, existing: parameters[0].ranges.length };
  });
  let applied = 0, skipped = 0;
  if (apply) await db.$transaction(async tx => {
    for (const target of targets) {
      const current = await tx.testParameter.findUnique({ where: { id: target.parameterId }, include: { investigation: true, ranges: true } });
      if (!current || current.investigation.code !== 'LS_6228740' || current.name !== target.name || current.unit !== '/cumm') throw new Error(`Target changed: ${target.name}`);
      if (current.ranges.length) { skipped++; continue; }
      await tx.parameterRange.create({ data: { parameterId: current.id, gender: 'Any', minAge: target.minAge, maxAge: target.maxAge, lowerBound: target.low, upperBound: target.high, textualNormal: JSON.stringify(target.metadata) } });
      applied++;
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', applied, skipped, targets }));
} finally { await db.$disconnect(); }
