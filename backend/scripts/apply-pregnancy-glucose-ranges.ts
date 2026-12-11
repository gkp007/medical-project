import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';
const path = process.argv.find(arg => arg.endsWith('.json')); if (!path) throw new Error('Provide Labsmart export');
const catalog = JSON.parse(readFileSync(path, 'utf8'));
const fields = [
  ['6228867', '9446614', 'Fasting', 65, 92], ['6228867', '9446615', '1 hour', 100, 180],
  ['6228867', '9446616', '2 hour', 65, 153], ['6228867', '9446617', '3 hour', 70, 125],
  ['6228968', '9446814', 'Glucose Challenge Test (GCT); Pregnancy , 75g Glucose', 70, 140],
] as const;
const plan = fields.map(([testId, fieldId, name, low, high]) => {
  const tests = catalog.tests.filter((test: any) => test.id === testId && /pregnancy/i.test(test.catalogCells?.[1] || ''));
  const sourceName = fieldId === '9446814' ? 'GLUCOSE CHALLENGE TEST (GCT); PREGNANCY, 75g GLUCOSE' : name;
  const matches = tests[0]?.parameters?.filter((field: any) => field.id === fieldId && field.name === sourceName) || [];
  const field = matches[0], range = field?.normalValue?.ranges?.[0];
  const unit = field?.rowCells?.length >= 5 ? field.rowCells[3] : field?.rowCells?.[0];
  if (tests.length !== 1 || matches.length !== 1 || unit !== 'mg/dL' || field.normalValue?.type !== 'numeric_range' || field.normalValue.ranges.length !== 1 || range.sex !== 'any' || range.minimumAge !== '0' || range.maximumAge !== '120' || range.minimumAgeUnit !== 'years' || range.maximumAgeUnit !== 'years' || Number(range.lower) !== low || Number(range.upper) !== high || range.display !== `${low} - ${high}` || range.displayOverride) throw new Error(`Pregnancy source changed: ${testId}/${fieldId}`);
  return { code: `LS_${testId}`, name, unit, fieldId, low, high, metadata: { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', clinicalContext: 'pregnant', displayRange: range.display, source: 'Labsmart test account', sourceField: fieldId, sourceUnit: unit } };
});
const apply = process.argv.includes('--apply'), connection = process.env.DATABASE_URL || '', schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  const targets = [];
  for (const item of plan) {
    const test = await db.investigation.findUnique({ where: { code: item.code }, include: { parameters: { include: { ranges: true } } } });
    const params = test?.parameters.filter(p => p.name === item.name && p.unit === item.unit) || [];
    if (params.length !== 1) throw new Error(`Pregnancy target identity or unit mismatch: ${item.code}/${item.name}`);
    targets.push({ ...item, parameterId: params[0].id, existing: params[0].ranges.length });
  }
  let applied = 0, skipped = 0;
  if (apply) await db.$transaction(async tx => {
    for (const item of targets) {
      const current = await tx.testParameter.findUnique({ where: { id: item.parameterId }, include: { investigation: true, ranges: true } });
      if (!current || current.investigation.code !== item.code || current.name !== item.name || current.unit !== item.unit) throw new Error(`Pregnancy target changed: ${item.code}/${item.name}`);
      if (current.ranges.length) { skipped++; continue; }
      await tx.parameterRange.create({ data: { parameterId: current.id, gender: 'Any', minAge: 0, maxAge: 120, lowerBound: item.low, upperBound: item.high, textualNormal: JSON.stringify(item.metadata) } }); applied++;
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', applied, skipped, targets }));
} finally { await db.$disconnect(); }
