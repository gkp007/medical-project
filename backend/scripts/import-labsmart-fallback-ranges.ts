import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// Explicit field identities with no corresponding interval in the supplied
// workbook. A missing or changed identity, unit, or display fails closed.
const mappings = [
  ['6228931', '9446731', 'Result', 'U/L'],
  ['6228981', '9446831', 'Result', 'µmol/L'],
  ['6228813', '9446542', 'Microalbuminuria', 'mg/L'],
  ['6228813', '9446543', 'Urinary creatinine', 'mg/dL'],
  ['6228866', '9446613', 'MPV', 'fL'],
  ['6228933', '9446741', 'Specific Gravity', ''],
  ['6228933', '9446742', 'pH', ''],
] as const;
const path = process.argv.find(arg => arg.endsWith('.json'));
if (!path) throw new Error('Provide the Labsmart export JSON');
const source = JSON.parse(readFileSync(path, 'utf8'));
const apply = process.argv.includes('--apply');
const url = process.env.DATABASE_URL || '';
const schema = new URL(url).searchParams.get('schema') || 'public';
const isolated = process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema);
if (apply && !isolated) await verifyReferenceDeployment(url, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  const plan: any[] = [];
  for (const [testId, fieldId, name, unit] of mappings) {
    const test = source.tests.find((t: any) => t.id === testId);
    const fields = test?.parameters?.filter((p: any) => p.id === fieldId && String(p.name).trim() === name) || [];
    if (fields.length !== 1) throw new Error(`Export identity mismatch ${testId}/${fieldId}`);
    const field = fields[0], sourceUnit = (field.rowCells.length >= 5 ? field.rowCells[3] : field.rowCells[0]) || '';
    if (sourceUnit !== unit || field.normalValue?.type !== 'numeric_range' || field.normalValue.ranges?.length !== 1) throw new Error(`Export unit or type mismatch ${testId}/${fieldId}`);
    const r = field.normalValue.ranges[0];
    const display = String(r.display || '').match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
    if (r.sex !== 'any' || r.minimumAge !== '0' || r.maximumAge !== '120' || r.minimumAgeUnit !== 'years' || r.maximumAgeUnit !== 'years' || r.lower === '' || r.upper === '' || r.displayOverride || !display || !Number.isFinite(Number(r.lower)) || !Number.isFinite(Number(r.upper)) || Number(r.lower) > Number(r.upper) || Number(display[1]) !== Number(r.lower) || Number(display[2]) !== Number(r.upper)) throw new Error(`Export range requires review ${testId}/${fieldId}`);
    const local = await db.investigation.findUnique({ where: { code: `LS_${testId}` }, include: { parameters: { include: { ranges: true } } } });
    const parameters = local?.parameters.filter(p => p.name === name && p.unit === unit) || [];
    if (parameters.length !== 1) throw new Error(`Local identity or unit mismatch ${testId}/${fieldId}`);
    const parameter = parameters[0];
    plan.push({ parameterId: parameter.id, code: `LS_${testId}`, fieldId, name, unit, status: parameter.ranges.length ? 'existing-range-preserved' : 'ready', range: { gender: 'Any', minAge: 0, maxAge: 120, lowerBound: Number(r.lower), upperBound: Number(r.upper), textualNormal: JSON.stringify({ selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange: r.display, source: 'Labsmart test account', sourceUrl: `https://app.labsmartlis.com${field.sourcePath}`, sourceField: fieldId, sourceUnit }) } });
  }
  if (apply) await db.$transaction(async tx => {
    for (const item of plan.filter(p => p.status === 'ready')) {
      if (await tx.parameterRange.count({ where: { parameterId: item.parameterId } })) throw new Error(`Range changed during import: ${item.code}/${item.fieldId}`);
      await tx.parameterRange.create({ data: { ...item.range, parameterId: item.parameterId } });
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000, maxWait: 10000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', plan }, null, 2));
} finally { await db.$disconnect(); }
