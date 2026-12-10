import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// A laboratory-configured investigation is required; the export's prices are
// not assumed to be valid for this laboratory.
const sourcePath = process.argv.find(arg => arg.endsWith('.json'));
const targetCode = process.argv.find(arg => arg.startsWith('--target-code='))?.slice('--target-code='.length);
if (!sourcePath || !targetCode) throw new Error('Provide the catalog export and --target-code=<existing HbA1c investigation>');
const catalog = JSON.parse(readFileSync(sourcePath, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const sources = catalog.tests.filter((test: any) => test.id === '6228808' && test.catalogCells?.[1] === 'HbA1c (Glycosylated Hemoglobin)');
const fields = sources[0]?.parameters || [];
if (sources.length !== 1 || fields.length !== 2 || fields[0].id !== '9446536' || fields[0].name !== 'HbA1c' || fields[0].rowCells?.[3] !== '%' || fields[1].id !== '9446537' || fields[1].name !== 'Estimated average glucose' || fields[1].rowCells?.[3] !== 'mg/dL') throw new Error('Labsmart HbA1c identity or unit changed');
const rows = workbook.rows.filter((row: any) => row.sheet === 'Diabetes & Glucose' && row.name === 'HbA1c');
const row = rows[0];
if (rows.length !== 1 || row.reference !== '<5.7' || row.unit !== '%' || row.population !== 'Adults' || row.specimen !== 'EDTA whole blood') throw new Error('Workbook HbA1c reference changed');
const db = new PrismaClient();
try {
  const target = await db.investigation.findUnique({ where: { code: targetCode }, include: { parameters: true } });
  if (!target) throw new Error('Target investigation must exist with a lab-configured price');
  if (!/hba1c|glycosylated h[ae]moglobin/i.test(target.name)) throw new Error('Target investigation is not identified as HbA1c');
  const metadata = { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', lowerOperator: 'none', upperOperator: 'lt', displayRange: row.reference, sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceReference: row.reference, sourceUnit: row.unit, sourcePopulation: row.population, sourceSpecimen: row.specimen, sourceNote: row.notes, sourceLabsmartField: fields[0].id };
  const plan = fields.map((field: any, index: number) => ({ id: `${target.id}_6228808_${field.id}`, code: `HBA1C_6228808_${field.id}`, name: field.name, unit: field.rowCells[3], inputType: 'numeric', sortOrder: index + 1, ranges: index === 0 ? [{ gender: 'Any', minAge: 18, maxAge: 1000, lowerBound: 0, upperBound: 5.7, textualNormal: JSON.stringify(metadata) }] : [] }));
  const apply = process.argv.includes('--apply');
  if (apply) {
    const connection = process.env.DATABASE_URL || '';
    const schema = new URL(connection).searchParams.get('schema') || 'public';
    if (!(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
    await db.$transaction(async tx => {
      const current = await tx.investigation.findUnique({ where: { id: target.id }, include: { parameters: true } });
      if (!current || current.code !== targetCode || current.name !== target.name || current.parameters.length) throw new Error('Target changed or already has parameters; refusing to overwrite');
      for (const { ranges, ...parameter } of plan) await tx.testParameter.create({ data: { ...parameter, investigationId: target.id, ranges: { create: ranges } } });
      await tx.investigation.update({ where: { id: target.id }, data: { testType: 'Multi parameter' } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  }
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', targetCode, targetId: target.id, plan }, null, 2));
} finally { await db.$disconnect(); }
