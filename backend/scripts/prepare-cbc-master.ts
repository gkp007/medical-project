import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// The exported panel is the source of order and stable Labsmart identities.
// Dry run by default; apply only after the deployed worksheet supports these IDs.
const sourcePath = process.argv.find(x => x.endsWith('.json'));
if (!sourcePath) throw new Error('Provide the Labsmart catalog export JSON path');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
// Workbook intervals apply from 18 years. Keep consistent Labsmart intervals
// below that cutoff, without translating units or resolving contradictory text.
function pediatricFallback(field: any, sourceUnit: string, targetUnit: string) {
  if ((sourceUnit || '').trim().toLowerCase() !== targetUnit.trim().toLowerCase() || field.normalValue?.type !== 'numeric_range') return [];
  const unitDays: Record<string, number> = { days: 1, months: 30.417, years: 365 };
  const unitLabel: Record<string, string> = { days: 'Days', months: 'Months', years: 'Years' };
  return (field.normalValue.ranges || []).flatMap((r: any) => {
    const minUnit = String(r.minimumAgeUnit || '').toLowerCase(), maxUnit = String(r.maximumAgeUnit || '').toLowerCase();
    const min = Number(r.minimumAge), max = Number(r.maximumAge), lower = Number(r.lower), upper = Number(r.upper);
    const gender = ({ any: 'Any', m: 'Male', f: 'Female' } as Record<string, string>)[String(r.sex).toLowerCase()];
    const display = String(r.display || '').match(/^\s*([+-]?[\d,]+(?:\.\d+)?)\s*[-–]\s*([+-]?[\d,]+(?:\.\d+)?)\s*$/);
    if (!unitDays[minUnit] || !unitDays[maxUnit] || !gender || r.minimumAge === '' || r.maximumAge === '' || r.lower === '' || r.upper === '' || ![min, max, lower, upper].every(Number.isFinite) || !Number.isInteger(min) || !Number.isInteger(max) || min < 0 || lower > upper || min * unitDays[minUnit] >= max * unitDays[maxUnit] || min * unitDays[minUnit] >= 18 * 365 || r.displayOverride || !display || Number(display[1].replace(/,/g, '')) !== lower || Number(display[2].replace(/,/g, '')) !== upper) return [];
    const clipped = max * unitDays[maxUnit] > 18 * 365;
    return [{ gender, minAge: min, maxAge: clipped ? 18 : max, lowerBound: lower, upperBound: upper, panicLower: null, panicUpper: null, textualNormal: JSON.stringify({ selectType: 'numeric_range', minAgeUnit: unitLabel[minUnit], maxAgeUnit: clipped ? 'Years' : unitLabel[maxUnit], displayRange: r.display, source: 'Labsmart test account', sourceUrl: `https://app.labsmartlis.com${field.sourcePath}`, sourceField: field.id, sourceUnit }) }];
  });
}
const panel = source.panels.find((p: any) => p.catalogCells?.[1] === 'Complete Blood Count (CBC)');
if (!panel || panel.members?.length !== 16) throw new Error('Expected CBC panel with 16 ordered members');
const prisma = new PrismaClient();
try {
  const cbc = await prisma.investigation.findUnique({ where: { code: 'CBC' }, include: { parameters: true } });
  if (!cbc) throw new Error('CBC master not found');
  const planned: any[] = [];
  for (const member of panel.members) {
    const exported = source.tests.find((t: any) => t.id === member.testId);
    if (!exported || !exported.parameters?.length) throw new Error(`Missing exported parameters for ${member.testId}`);
    const local = await prisma.investigation.findUnique({ where: { code: `LS_${member.testId}` }, include: { parameters: { include: { ranges: true } } } });
    if (!local) throw new Error(`Missing local source test LS_${member.testId}`);
    const multi = exported.parameters.length > 1;
    for (const field of exported.parameters) {
      const norm = (s: string) => s.trim().toLowerCase();
      const matches = local.parameters.filter(p => norm(p.name) === norm(field.name));
      if (matches.length !== 1) throw new Error(`Ambiguous local mapping: ${member.testId} / ${field.name}`);
      const p = matches[0];
      const sourceUnit = field.rowCells.length >= 5 ? field.rowCells[3] : field.rowCells[0];
      const unitMatches = norm(sourceUnit || '') === norm(p.unit);
      let targetUnit = p.unit;
      let ranges = unitMatches ? p.ranges.map(({id, parameterId, ...range}) => range) : [];
      let resolution = unitMatches ? 'existing-compatible-unit' : 'unresolved';
      const workbookOverrides: Record<string, { names: string[]; unit: string; sourceUnit?: string; factor?: number; skipPediatric?: boolean }> = {
        '6228737': { names: ['Haemoglobin (adult male)', 'Haemoglobin (adult female)'], unit: 'g/dL', sourceUnit: 'g/dL' },
        '6228738': { names: ['WBC count'], unit: 'cumm', sourceUnit: '×10^3/µL', factor: 1000 },
        '6228746': { names: ['Platelet count'], unit: 'lakhs/cumm', sourceUnit: '×10^3/µL', factor: 0.01, skipPediatric: true },
        '6228755': { names: ['RBC count (male)', 'RBC count (female)'], unit: 'million/cumm', sourceUnit: '×10^6/µL' },
        '6228756': { names: ['Haematocrit / PCV (male)', 'Haematocrit / PCV (female)'], unit: '%', sourceUnit: '%' },
        '6228757': { names: ['MCV'], unit: 'fL', sourceUnit: 'fL' },
        '6228758': { names: ['MCH'], unit: 'pg', sourceUnit: 'pg' },
        '6228743': { names: ['MCHC'], unit: 'g/dL', sourceUnit: 'g/dL' },
        '6228765': { names: ['RDW-CV'], unit: '%', sourceUnit: '%' },
      };
      const differentialNames: Record<string, string> = { '9446441': 'Neutrophils', '9446442': 'Lymphocytes', '9446443': 'Eosinophils', '9446444': 'Monocytes', '9446445': 'Basophils' };
      const override: (typeof workbookOverrides)[string] | undefined = member.testId === '6228739' && differentialNames[field.id] ? { names: [differentialNames[field.id]], unit: '%', sourceUnit: '%' } : workbookOverrides[member.testId];
      if (override) {
        targetUnit = override.unit;
        ranges = override.names.map(name => {
          const rows = workbook.rows.filter((r: any) => r.sheet === 'CBC & Haematology' && r.name === name);
          if (rows.length !== 1) throw new Error(`Workbook source is ambiguous: ${name}`);
          const row = rows[0], match = String(row.reference).match(/^\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*$/);
          if (!match) throw new Error(`Workbook interval is not a simple range: ${name}`);
          if (override.sourceUnit && row.unit !== override.sourceUnit) throw new Error(`Unexpected workbook unit for ${name}`);
          const gender = /\(adult male\)|\(male\)/i.test(name) ? 'Male' : /\(adult female\)|\(female\)/i.test(name) ? 'Female' : 'Any';
          const clinicalContext = /non-pregnant/i.test(row.population || '') ? 'non_pregnant' : 'any';
          const factor = override.factor ?? 1, lower = Number((Number(match[1]) * factor).toPrecision(12)), upper = Number((Number(match[2]) * factor).toPrecision(12));
          return { gender, minAge: 18, maxAge: 1000, lowerBound: lower, upperBound: upper, panicLower: null, panicUpper: null, textualNormal: JSON.stringify({ selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', clinicalContext, displayRange: `${lower} - ${upper}`, sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: row.sheet, sourceRow: row.row, sourceUnit: row.unit, conversionFactor: factor, sourceNote: row.notes || null }) };
        });
        if (!override.skipPediatric) ranges.push(...pediatricFallback(field, sourceUnit, targetUnit));
        resolution = 'workbook-adult-with-compatible-pediatric-fallback';
      } else if (!unitMatches || ranges.length === 0) {
        // Only these explicitly identified CBC fields are resolved automatically.
        // The user-provided workbook takes precedence for adult MCHC and RDW-CV.
        const labsmartOnly = new Set(['6228744', '6228767', '6234691', '6228764', '6234692', '6228766']);
        if (labsmartOnly.has(member.testId)) {
          targetUnit = sourceUnit;
          const observed = field.normalValue;
          if (observed?.type !== 'numeric_range' || observed.ranges.length !== 1) throw new Error(`Unexpected Labsmart range: ${field.name}`);
          const r = observed.ranges[0];
          const lower = Number(r.lower), upper = Number(r.upper), minAge = Number(r.minimumAge), maxAge = Number(r.maximumAge);
          const display = String(r.display || '').match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
          if (!r.lower || !r.upper || !r.minimumAge || !r.maximumAge || !Number.isFinite(lower) || !Number.isFinite(upper) || lower > upper || !Number.isInteger(minAge) || !Number.isInteger(maxAge) || minAge >= maxAge || r.sex !== 'any' || r.minimumAgeUnit !== 'years' || r.maximumAgeUnit !== 'years' || r.displayOverride || !display || Number(display[1]) !== lower || Number(display[2]) !== upper) throw new Error(`Labsmart range requires review: ${field.name}`);
          ranges = [{ gender: 'Any', minAge, maxAge, lowerBound: lower, upperBound: upper, panicLower: null, panicUpper: null, textualNormal: JSON.stringify({ selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', displayRange: r.display, source: 'Labsmart test account', sourceUrl: `https://app.labsmartlis.com${field.sourcePath}`, sourceField: field.id, sourceUnit }) }];
          resolution = 'labsmart-fallback';
        }
      }
      planned.push({ id: `${cbc.id}_${member.testId}${multi ? `_${field.id}` : ''}`, sourceParameterId: p.id, sourceUnit, unitMatches, resolution, code: `CBC_${member.testId}${multi ? `_${field.id}` : ''}`, name: p.name, unit: targetUnit, method: p.method, formula: p.formula, isCalculated: p.isCalculated, isOptional: p.isOptional, inputType: p.inputType, defaultResult: p.defaultResult, groupBy: multi ? local.name : null, sortOrder: planned.length + 1, ranges });
    }
  }
  const ids = new Set(planned.map(p => p.id));
  if (ids.size !== planned.length) throw new Error('Duplicate parameter identity');
  const existing = await prisma.testParameter.findMany({ where: { id: { in: [...ids] } }, select: { id: true, investigationId: true } });
  if (existing.some(p => p.investigationId !== cbc.id)) throw new Error('Parameter identity belongs to another test');
  const apply = process.argv.includes('--apply');
  if (apply) {
    const schema = new URL(process.env.DATABASE_URL || '').searchParams.get('schema') || 'public';
    if (!(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(process.env.DATABASE_URL || '', process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
    if (planned.some(p => p.resolution === 'unresolved')) throw new Error('Resolve unit discrepancies before creating CBC parameters');
    if (cbc.parameters.length) throw new Error('CBC already has parameters; refusing to overwrite');
    // This migration relies on stable fallback IDs and preserves the original
    // source ranges as they exist now; it does not interpret Labsmart defaults.
    await prisma.$transaction(async tx => {
      if (await tx.testParameter.count({ where: { investigationId: cbc.id } })) throw new Error('CBC master changed during migration');
      for (const { sourceParameterId, sourceUnit, unitMatches, resolution, ranges, ...data } of planned) {
        await tx.testParameter.create({ data: { ...data, investigationId: cbc.id, ranges: { create: ranges } } });
      }
      await tx.investigation.update({ where: { id: cbc.id }, data: { testType: 'Multi parameter' } });
    }, { timeout: 60000, maxWait: 10000 });
  }
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', cbcId: cbc.id, existingParameters: cbc.parameters.length, parameterCount: planned.length, plan: planned }, null, 2));
} finally { await prisma.$disconnect(); }
