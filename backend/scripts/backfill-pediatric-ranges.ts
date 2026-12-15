import * as fs from 'fs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const CATALOG_PATH = 'C:/Users/hp/Downloads/labsmart-catalog-2026-12-10T00-51-57-479Z.json';

function toYears(val: number, unit: string): number {
  const u = (unit || 'years').toLowerCase();
  if (u.startsWith('day')) return val / 365;
  if (u.startsWith('month')) return val / 12;
  return val;
}

function capUnit(u: string): 'Days' | 'Months' | 'Years' {
  const l = (u || 'years').toLowerCase();
  if (l.startsWith('day')) return 'Days';
  if (l.startsWith('month')) return 'Months';
  return 'Years';
}

function capSex(s: string): 'Any' | 'Male' | 'Female' {
  const l = (s || 'any').toLowerCase();
  if (l === 'male' || l === 'm') return 'Male';
  if (l === 'female' || l === 'f') return 'Female';
  return 'Any';
}

async function main() {
  const apply = process.argv.includes('--apply');
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const catTests: any[] = catalog.tests || [];

  const catByTestId = new Map<string, any>();
  const catByParamId = new Map<string, { test: any; param: any }>();
  for (const t of catTests) {
    if (t.id) catByTestId.set(String(t.id), t);
    for (const pm of t.parameters || []) {
      if (pm.id) catByParamId.set(String(pm.id), { test: t, param: pm });
    }
  }

  const dbParams = await prisma.testParameter.findMany({
    include: {
      investigation: { select: { code: true, name: true } },
      ranges: true,
    },
  });

  const missingUnder18 = dbParams.filter(
    (pm) => pm.ranges.length > 0 && !pm.ranges.some((r) => toYears(r.minAge, (() => { try { return JSON.parse(r.textualNormal || '{}').minAgeUnit || 'Years'; } catch { return 'Years'; } })()) < 18)
  );

  console.log(`Found ${missingUnder18.length} parameters with ranges only >= 18y.`);

  let matchedParams = 0;
  let totalInserted = 0;
  const unmatched: string[] = [];

  for (const pm of missingUnder18) {
    let catParam: any = null;

    // 1. Try matching by trailing numeric field ID (e.g. CBC_6228739_9446445)
    const fieldIdMatch = pm.code.match(/_(\d{6,})$/);
    if (fieldIdMatch && catByParamId.has(fieldIdMatch[1])) {
      catParam = catByParamId.get(fieldIdMatch[1])!.param;
    }

    // 2. Try matching by Labsmart test ID (LS_6228738, CBC_6228746, CBCABS_6228746, HBA1C_6228808_...)
    if (!catParam) {
      const testIdMatch = pm.code.match(/(?:LS|CBC|CBCABS|HBA1C)_(\d+)/) || pm.investigation.code.match(/^LS_(\d+)$/);
      if (testIdMatch && catByTestId.has(testIdMatch[1])) {
        const catTest = catByTestId.get(testIdMatch[1]);
        const fields = catTest.parameters || [];
        catParam =
          fields.find((f: any) => String(f.name || '').trim().toLowerCase() === pm.name.trim().toLowerCase()) ||
          (fields.length === 1 ? fields[0] : null);
      }
    }

    // 3. Fallback: match by parameter name across catalog tests whose name matches
    if (!catParam) {
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const targetParam = norm(pm.name);
      for (const t of catTests) {
        const found = (t.parameters || []).find((f: any) => norm(f.name || '') === targetParam);
        if (found && (found.normalValue?.ranges?.length || 0) > 0) {
          catParam = found;
          break;
        }
      }
    }

    const catRanges: any[] = catParam?.normalValue?.ranges || [];
    if (catRanges.length === 0) {
      unmatched.push(`${pm.investigation.code} | ${pm.code} (${pm.name})`);
      continue;
    }

    const toAdd: any[] = [];
    for (const cr of catRanges) {
      const minVal = Number(cr.minimumAge ?? 0);
      const minUnit = capUnit(cr.minimumAgeUnit);
      let maxVal = Number(cr.maximumAge ?? 120);
      let maxUnit = capUnit(cr.maximumAgeUnit);

      const minY = toYears(minVal, minUnit);
      const maxY = toYears(maxVal, maxUnit);

      if (minY >= 18) continue; // already covered by adult workbook range

      // Clip ranges that extend past 18 so they do not overlap the 18-1000 adult workbook range
      if (maxY > 18) {
        maxVal = 18;
        maxUnit = 'Years';
      }

      let lower = cr.lower !== undefined && cr.lower !== '' ? Number(cr.lower) : null;
      let upper = cr.upper !== undefined && cr.upper !== '' ? Number(cr.upper) : null;
      if (lower === null && upper === null) continue;

      const unitLower = (pm.unit || '').toLowerCase();
      let displayOverride = String(cr.displayOverride || cr.display || '').trim();
      if (unitLower.includes('lakh') && ((lower !== null && lower >= 10000) || (upper !== null && upper >= 10000))) {
        if (lower !== null) lower = Math.round((lower / 100000) * 100) / 100;
        if (upper !== null) upper = Math.round((upper / 100000) * 100) / 100;
        displayOverride = `${lower} - ${upper}`;
      }

      const effectiveLower = lower ?? 0;
      const effectiveUpper = upper ?? 0;
      const displayRange =
        displayOverride ||
        (lower !== null && upper !== null ? `${lower} - ${upper}` : lower !== null ? `>= ${lower}` : `<= ${upper}`);

      toAdd.push({
        parameterId: pm.id,
        minAge: minVal,
        maxAge: maxVal,
        gender: capSex(cr.sex),
        lowerBound: effectiveLower,
        upperBound: effectiveUpper,
        textualNormal: JSON.stringify({
          selectType: 'numeric_range',
          minAgeUnit: minUnit,
          maxAgeUnit: maxUnit,
          displayRange,
          lowerOperator: lower !== null ? 'gte' : 'none',
          upperOperator: upper !== null ? 'lte' : 'none',
          source: 'Labsmart test account',
          sourceField: String(catParam.id || ''),
        }),
      });
    }

    if (toAdd.length === 0) {
      unmatched.push(`${pm.investigation.code} | ${pm.code} (${pm.name}) [all >=18]`);
      continue;
    }

    matchedParams++;
    totalInserted += toAdd.length;
    console.log(
      `  + ${pm.investigation.code} | ${pm.code} (${pm.name}): adding ${toAdd.length} <18 range(s): ` +
        toAdd.map((r) => `${r.gender}:${r.minAge}${JSON.parse(r.textualNormal).minAgeUnit[0]}-${r.maxAge}${JSON.parse(r.textualNormal).maxAgeUnit[0]}=${JSON.parse(r.textualNormal).displayRange}`).join(', ')
    );

    if (apply) {
      await prisma.parameterRange.createMany({ data: toAdd });
    }
  }

  console.log(`\nSummary (${apply ? 'APPLIED' : 'DRY-RUN'}): matchedParams=${matchedParams}, ranges=${totalInserted}, unmatched=${unmatched.length}`);
  if (unmatched.length > 0) {
    console.log('Unmatched:', unmatched.join(' ; '));
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
