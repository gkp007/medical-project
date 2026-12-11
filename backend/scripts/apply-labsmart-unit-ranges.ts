import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// Explicit field IDs without a corresponding workbook reference. Values and
// units are preserved from the exported Labsmart editor; no conversions occur.
const mappings = [
  ['6228830','9446561','Anti TPO','mg/dL','IU/mL'], ['6228846','9446583','CA 15-3','mg/dL','U/mL'],
  ['6228847','9446584','CA 19-9','mg/dL','U/mL'], ['6228849','9446586','CA 242','mg/dL','U/mL'],
  ['6228848','9446585','CA 50','mg/dL','U/mL'], ['6228850','9446587','CA 72-4','mg/dL','U/mL'],
  ['6228842','9446579','Calcitonin','mg/dL','pg/mL'], ['6228980','9446829','Fasting Insulin','mg/dL','µIU/mL'],
  ['6228984','9446834','Homocysteine','mg/dL','µmol/L'], ['6228966','9446812','NT- ProBNP (N-TERMINAL PRO B TYPE NATRIURETIC PEPTIDE)','mg/dL','pg/mL'],
  ['6228978','9446827','Parathyroid Hormone (PTH)','ng/mL','pg/mL'], ['6228977','9446826','Serum Cholinesterase','mg/dL','U/L'],
  ['6228819','9446550','Serum IgE','mg/dL','IU/mL'], ['6228979','9446828','Serum Zinc','mg/dL','μg/dl'],
  ['6228831','9446562','Thyroglobulin (TG)','mg/dL','ng/mL'], ['6228832','9446563','Thyroglobulin Antibody (TgAb)','mg/dL','IU/mL'],
  ['6228858','9446604','UIBC','mg/dL','μg/dl'], ['6228851','9446588','H-ALB','mg/dL','μg/mL'],
  ['6228813','9446544','Urinary Albumin Creatinine Ratio (UACR)','mg/g','mg/g'],
  ['6228924','9446690','Quantity','ml','ml'], ['6228794','9446515','Total Lipid','mg/dL','mg%'],
  ['6228899','9446657','Gran #','x10^3/μL','x10^3/μL'], ['6228899','9446658','Lym #','x10^3/μL','x10^3/μL'],
  ['6228899','9446659','Mid #','x10^3/μL','x10^3/μL'], ['6228899','9446660','Gran %','%','%'],
  ['6228899','9446661','Lym %','%','%'], ['6228899','9446662','Mid %','%','%'],
  ['6228840','9446577','CK-MB','mg/dL','ng/mL'], ['6228814','9446545','CPK-MB','mg/dL','ng/mL'],
  ['6228791','9446512','LDL / HDL','mg/dL','','Ratio'],
] as const;
const sourcePath = process.argv.find(arg => arg.endsWith('.json')); if (!sourcePath) throw new Error('Provide Labsmart export');
const catalog = JSON.parse(readFileSync(sourcePath, 'utf8'));
const plan = mappings.map(([testId, fieldId, name, oldUnit, expectedUnit, ...targetUnit]) => {
  const tests = catalog.tests.filter((test: any) => test.id === testId);
  const fields = tests[0]?.parameters?.filter((field: any) => field.id === fieldId && field.name.trim() === name) || [];
  const field = fields[0], r = field?.normalValue?.ranges?.[0];
  const unit = field?.rowCells?.length >= 5 ? field.rowCells[3] : field?.rowCells?.[0];
  if (tests.length !== 1 || fields.length !== 1 || unit !== expectedUnit || field.normalValue?.type !== 'numeric_range' || field.normalValue.ranges.length !== 1 || r.sex !== 'any' || r.minimumAge !== '0' || r.maximumAge !== '120' || r.minimumAgeUnit !== 'years' || r.maximumAgeUnit !== 'years' || r.lower === '' || r.upper === '') throw new Error(`Labsmart source changed: ${testId}/${fieldId}`);
  const low = Number(r.lower), high = Number(r.upper), display = String(r.display || '').trim();
  const upper = display.match(/^<\s*([\d,.]+)(?:\s+.*)?$/);
  const bounded = display.match(/^([\d,.]+)\s*[-–]\s*([\d,.]+)$/);
  const number = (value: string) => Number(value.replace(/,/g, ''));
  if (!Number.isFinite(low) || !Number.isFinite(high) || low > high || (upper ? low !== 0 || number(upper[1]) !== high : !bounded || number(bounded[1]) !== low || number(bounded[2]) !== high) || (r.displayOverride && r.displayOverride.trim() !== display)) throw new Error(`Labsmart displayed reference conflicts: ${testId}/${fieldId}`);
  const metadata = { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange: display, ...(upper ? { lowerOperator: 'none', upperOperator: 'lt' } : {}), source: 'Labsmart test account', sourceField: fieldId, sourceUnit: unit };
  return { code: `LS_${testId}`, fieldId, name, oldUnit, unit: targetUnit[0] ?? unit, low, high, metadata };
});
const apply = process.argv.includes('--apply'), connection = process.env.DATABASE_URL || '', schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  const tests = await db.investigation.findMany({ where: { code: { in: plan.map(p => p.code) } }, include: { parameters: { include: { ranges: true } } } });
  const targets = plan.map(item => {
    const params = tests.find(test => test.code === item.code)?.parameters.filter(p => p.name === item.name) || [];
    if (params.length !== 1) throw new Error(`Target identity mismatch: ${item.code}/${item.name}`);
    return { ...item, parameterId: params[0].id, currentUnit: params[0].unit, existing: params[0].ranges.length };
  });
  let applied = 0, skipped = 0;
  if (apply) await db.$transaction(async tx => {
    for (const item of targets) {
      const p = await tx.testParameter.findUnique({ where: { id: item.parameterId }, include: { investigation: true, ranges: true } });
      if (!p || p.investigation.code !== item.code || p.name !== item.name) throw new Error(`Target changed: ${item.code}/${item.name}`);
      if (p.ranges.length) { skipped++; continue; }
      if (p.unit !== item.oldUnit) throw new Error(`Unit changed: ${item.code}/${item.name}`);
      await tx.testParameter.update({ where: { id: p.id }, data: { unit: item.unit, ranges: { create: [{ gender: 'Any', minAge: 0, maxAge: 120, lowerBound: item.low, upperBound: item.high, textualNormal: JSON.stringify(item.metadata) }] } } }); applied++;
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', applied, skipped, targets }));
} finally { await db.$disconnect(); }
