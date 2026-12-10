import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// A billable investigation and its price must already be configured by the lab.
// Reuse the migrated standard CBC's matching master rows, and import the two
// additional Labsmart members with stable, panel-specific identities.
const sourcePath = process.argv.find(x => x.endsWith('.json'));
const targetCode = process.argv.find(x => x.startsWith('--target-code='))?.slice('--target-code='.length);
if (!sourcePath || !targetCode || targetCode === 'CBC') throw new Error('Provide catalog JSON and --target-code=<existing absolute CBC investigation>');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const panel = source.panels.find((p: any) => p.catalogCells?.[1] === 'CBC (with absolute counts)');
if (panel?.members?.length !== 14) throw new Error('Expected 14 ordered absolute CBC members');
const db = new PrismaClient();
try {
  const standard = await db.investigation.findUnique({ where: { code: 'CBC' }, include: { parameters: { include: { ranges: true } } } });
  const target = await db.investigation.findUnique({ where: { code: targetCode }, include: { parameters: true } });
  if (!standard || standard.parameters.length !== 20) throw new Error('Standard CBC must be migrated first');
  if (!target) throw new Error('Target investigation must exist with a lab-configured price');
  const plan: any[] = [];
  const absoluteNames: Record<string, string> = { '9446446': 'Absolute neutrophil count (ANC)', '9446447': 'Absolute lymphocyte count', '9446448': 'Absolute eosinophil count', '9446449': 'Absolute monocyte count' };
  const percentageIds: Record<string, string> = { '9446446': '9446441', '9446447': '9446442', '9446448': '9446443', '9446449': '9446444', '9446450': '9446445' };
  for (const member of panel.members) {
    const test = source.tests.find((t: any) => t.id === member.testId);
    if (!test?.parameters?.length) throw new Error(`Missing Labsmart member ${member.testId}`);
    for (const field of test.parameters) {
      const suffix = `${member.testId}${test.parameters.length > 1 ? `_${field.id}` : ''}`;
      const id = `${target.id}_${suffix}`, sourceCode = `CBC_${suffix}`, code = `CBCABS_${suffix}`;
      if (member.testId === '6228740') {
        const percentageId = percentageIds[field.id];
        if (!percentageId || field.rowCells[3] !== 'x10^3/μL') throw new Error(`Unexpected absolute field ${field.id}`);
        const observed = field.normalValue?.ranges;
        if (field.normalValue?.type !== 'numeric_range' || observed?.length !== 1) throw new Error(`Unexpected reference ${field.id}`);
        const r = observed[0];
        const displayBounds = String(r.display || '').match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
        if (r.sex !== 'any' || r.minimumAge !== '0' || r.maximumAge !== '120' || r.minimumAgeUnit !== 'years' || r.maximumAgeUnit !== 'years' || r.displayOverride || !r.lower || !r.upper || !Number.isFinite(Number(r.lower)) || !Number.isFinite(Number(r.upper)) || Number(r.lower) > Number(r.upper) || !displayBounds || Number(displayBounds[1]) !== Number(r.lower) || Number(displayBounds[2]) !== Number(r.upper)) throw new Error(`Unresolved reference ${field.id}`);
        const row = absoluteNames[field.id] ? workbook.rows.find((x: any) => x.sheet === 'CBC & Haematology' && x.name === absoluteNames[field.id]) : null;
        const ranges: any[] = [];
        const meta = (displayRange: string, extra: any) => JSON.stringify({ selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange, ...extra });
        if (row) {
          const bounds = String(row.reference).match(/^\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*$/);
          if (!bounds || row.unit !== '×10^3/µL' || row.population !== 'Adults') throw new Error(`Unresolved workbook entry ${field.id}`);
          ranges.push({ gender: 'Any', minAge: 18, maxAge: 1000, lowerBound: Number(bounds[1]), upperBound: Number(bounds[2]), panicLower: null, panicUpper: null, textualNormal: meta(`${bounds[1]} - ${bounds[2]}`, { sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceUnit: row.unit, sourceNote: row.notes || null }) });
        }
        ranges.push({ gender: 'Any', minAge: 0, maxAge: row ? 18 : 120, lowerBound: Number(r.lower), upperBound: Number(r.upper), panicLower: null, panicUpper: null, textualNormal: meta(r.display, { source: 'Labsmart test account', sourceField: field.id, sourceUnit: field.rowCells[3] }) });
        plan.push({ id, code, name: field.name, unit: field.rowCells[3], method: '', formula: `CBCABS_6228738 * CBCABS_6228739_${percentageId} / 100000`, isCalculated: true, isOptional: false, inputType: 'numeric', defaultResult: null, groupBy: test.catalogCells[1], sortOrder: plan.length + 1, ranges });
      } else if (member.testId === '6228768') {
        if (field.id !== '9446485') throw new Error('Unexpected NLR field');
        plan.push({ id, code, name: field.name, unit: '', method: '', formula: 'CBCABS_6228739_9446441 / CBCABS_6228739_9446442', isCalculated: true, isOptional: false, inputType: 'numeric', defaultResult: null, groupBy: null, sortOrder: plan.length + 1, ranges: [] });
      } else {
        const matches = standard.parameters.filter(p => p.code === sourceCode);
        if (matches.length !== 1) throw new Error(`Missing or ambiguous standard CBC parameter ${sourceCode}`);
        const p = matches[0];
        const { id: oldId, investigationId, ranges, ...rest } = p;
        plan.push({ ...rest, id, code, formula: p.formula?.replace(/\bCBC_/g, 'CBCABS_') ?? null, sortOrder: plan.length + 1, ranges: ranges.map(({ id: rangeId, parameterId, ...range }) => range) });
      }
    }
  }
  if (new Set(plan.map(p => p.id)).size !== plan.length || new Set(plan.map(p => p.code)).size !== plan.length) throw new Error('Duplicate panel parameter identity');
  const total = plan.find(p => p.code === 'CBCABS_6228738');
  if (!total || !['cumm', '/cumm', 'cells/µl', 'cells/μl'].includes(total.unit.trim().toLowerCase())) throw new Error('Total leukocyte count must be in cells per microliter for the absolute-count formulas');
  for (const percentageId of Object.values(percentageIds)) {
    const percentage = plan.find(p => p.code === `CBCABS_6228739_${percentageId}`);
    if (!percentage || percentage.unit.trim() !== '%') throw new Error(`Differential ${percentageId} must use percent for the absolute-count formulas`);
  }
  const apply = process.argv.includes('--apply');
  if (apply) {
    const schema = new URL(process.env.DATABASE_URL || '').searchParams.get('schema') || 'public';
    if (!(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(process.env.DATABASE_URL || '', process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
    if (target.parameters.length) throw new Error('Target already has parameters; refusing to overwrite');
    await db.$transaction(async tx => {
      if (await tx.testParameter.count({ where: { investigationId: target.id } })) throw new Error('Target changed during migration');
      for (const { ranges, ...data } of plan) await tx.testParameter.create({ data: { ...data, investigationId: target.id, ranges: { create: ranges } } });
      await tx.investigation.update({ where: { id: target.id }, data: { testType: 'Multi parameter' } });
    }, { timeout: 60000, maxWait: 10000 });
  }
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', targetCode, targetId: target.id, parameterCount: plan.length, plan }, null, 2));
} finally { await db.$disconnect(); }
