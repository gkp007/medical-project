import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

const path = process.argv.find(arg => arg.endsWith('.json')); if (!path) throw new Error('Provide Labsmart export');
const source = JSON.parse(readFileSync(path, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const mappings = [
  { test: '6228891', field: '9446649', name: 'Total PSA', oldUnit: 'Index', sheet: 'Other Biochemistry', row: 12, sourceName: 'PSA total', population: 'Adult male', reference: 'Often <4', note: 'Age- and risk-dependent; not a universal normal/abnormal boundary', gender: 'Male', upper: 4 },
  { test: '6228953', field: '9446792', name: 'Alfa Fetoprotein, AFP', oldUnit: 'ng/mL', sheet: 'Other Biochemistry', row: 13, sourceName: 'AFP', population: 'Adults', reference: 'Often <10', note: 'Assay-specific; pregnancy and liver disease affect', gender: 'Any', upper: 10 },
] as const;
const plan = mappings.map(item => {
  const fields = source.tests.filter((test: any) => test.id === item.test).flatMap((test: any) => test.parameters.filter((field: any) => field.id === item.field && field.name.trim() === item.name));
  const rows = workbook.rows.filter((row: any) => row.sheet === item.sheet && row.row === item.row);
  const row = rows[0];
  if (fields.length !== 1 || fields[0].rowCells?.[0] !== 'ng/mL' || rows.length !== 1 || row.name !== item.sourceName || row.unit !== 'ng/mL' || row.population !== item.population || row.reference !== item.reference || row.notes !== item.note) throw new Error(`Qualified reference source changed: ${item.name}`);
  const metadata = { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', referenceOnly: true, displayRange: row.reference, sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceReference: row.reference, sourceUnit: row.unit, sourcePopulation: row.population, sourceSpecimen: row.specimen, sourceNote: row.notes, sourceLabsmartField: item.field };
  return { ...item, code: `LS_${item.test}`, unit: 'ng/mL', metadata };
});
const apply = process.argv.includes('--apply'), connection = process.env.DATABASE_URL || '', schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '', ['referenceOnly']);
const db = new PrismaClient();
try {
  const tests = await db.investigation.findMany({ where: { code: { in: plan.map(item => item.code) } }, include: { parameters: { include: { ranges: true } } } });
  const targets = plan.map(item => {
    const matches = tests.find(test => test.code === item.code)?.parameters.filter(parameter => parameter.name === item.name) || [];
    if (matches.length !== 1) throw new Error(`Qualified reference target mismatch: ${item.name}`);
    return { ...item, parameterId: matches[0].id, currentUnit: matches[0].unit, existing: matches[0].ranges.length };
  });
  let applied = 0, skipped = 0;
  if (apply) await db.$transaction(async tx => {
    for (const target of targets) {
      const current = await tx.testParameter.findUnique({ where: { id: target.parameterId }, include: { investigation: true, ranges: true } });
      if (!current || current.investigation.code !== target.code || current.name !== target.name) throw new Error(`Target changed: ${target.name}`);
      if (current.ranges.length) { skipped++; continue; }
      if (current.unit !== target.oldUnit) throw new Error(`Unit changed: ${target.name}`);
      await tx.testParameter.update({ where: { id: current.id }, data: { unit: target.unit, ranges: { create: [{ gender: target.gender, minAge: 18, maxAge: 1000, lowerBound: 0, upperBound: target.upper, textualNormal: JSON.stringify(target.metadata) }] } } });
      applied++;
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', applied, skipped, targets }));
} finally { await db.$disconnect(); }
