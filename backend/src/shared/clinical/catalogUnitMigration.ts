import { Prisma, PrismaClient } from '@prisma/client';
import { normalizedUnit } from './resultUnits.js';

// Each mapping identifies the exported field, known incorrect project unit and
// workbook rows explicitly. No name-only matching or inferred conversion occurs.
const mappings = [
  { test: '6228818', field: '9446549', name: 'Gamma Glutamyl Transferase, GGT', oldUnit: 'mg/dL', labsmartUnit: 'IU/L', unit: 'U/L', rows: [['Liver Function', 8, 'Any', 'any']] },
  { test: '6228985', field: '9446835', name: 'Serum LDH', oldUnit: 'mg/dL', labsmartUnit: 'U/L', unit: 'U/L', rows: [['Liver Function', 13, 'Any', 'any']] },
  { test: '6228903', field: '9446666', name: 'Testosterone Total', oldUnit: 'Index', labsmartUnit: 'ng/dl', unit: 'ng/dL', rows: [['Thyroid & Hormones', 9, 'Male', 'any']] },
  { test: '6228810', field: '9446539', name: 'Globulin', oldUnit: 'mg/dL', labsmartUnit: 'g/dl', unit: 'g/dL', rows: [['Liver Function', 11, 'Any', 'any']] },
  { test: '6228807', field: '9446535', name: 'Serum Amylase', oldUnit: 'mg/dL', labsmartUnit: 'IU/L', unit: 'U/L', rows: [['Other Biochemistry', 2, 'Any', 'any']] },
  { test: '6228838', field: '9446569', name: 'Creatine Kinase', oldUnit: 'mg/dL', labsmartUnit: 'IU/L', unit: 'U/L', rows: [['Other Biochemistry', 4, 'Any', 'any']] },
  { test: '6228812', field: '9446541', name: 'Ferritin', oldUnit: 'mg/dL', labsmartUnit: 'ng/mL', unit: 'ng/mL', rows: [['Iron & Vitamins', 6, 'Male', 'any'], ['Iron & Vitamins', 7, 'Female', 'any']] },
  { test: '6228855', field: '9446601', name: 'Total Iron Binding Capacity (TIBC)', oldUnit: 'mg/dL', labsmartUnit: 'μg/dl', unit: 'µg/dL', rows: [['Iron & Vitamins', 4, 'Any', 'any']] },
  { test: '6228854', field: '9446600', name: 'Iron', oldUnit: 'mg/dL', labsmartUnit: 'μg/dl', unit: 'µg/dL', rows: [['Iron & Vitamins', 2, 'Male', 'any'], ['Iron & Vitamins', 3, 'Female', 'any']] },
  { test: '6228856', field: '9446602', name: 'Transferrin Saturation', oldUnit: 'mg/dL', labsmartUnit: '%', unit: '%', rows: [['Iron & Vitamins', 5, 'Any', 'any']] },
  { test: '6228948', field: '9446787', name: 'Thyroid-Stimulating Hormone, TSH', oldUnit: 'ng/mL', labsmartUnit: 'µIU/mL', unit: 'mIU/L', rows: [['Thyroid & Hormones', 2, 'Any', 'non_pregnant']] },
  { test: '6228845', field: '9446582', name: 'CA 125', oldUnit: 'mg/dL', labsmartUnit: 'U/mL', unit: 'U/mL', rows: [['Other Biochemistry', 15, 'Any', 'any']] },
  // The workbook is authoritative for both unit and limits; retain Labsmart's
  // conflicting unit text as provenance without converting its values.
  { test: '6228811', field: '9446540', name: 'Lipase', oldUnit: 'mg/dL', labsmartUnit: 'U/I', unit: 'U/L', rows: [['Other Biochemistry', 3, 'Any', 'any']] },
  { test: '6228885', field: '9446641', name: 'C-Reactive Protein, CRP (Quantitative)', oldUnit: 'Index', labsmartUnit: 'mg/L', unit: 'mg/L', rows: [['Inflammation & Coag', 2, 'Any', 'any']] },
  { test: '6228862', field: '9446608', name: 'High-Sensitivity C-Reactive Protein', oldUnit: 'mg/dL', labsmartUnit: 'mg/L', unit: 'mg/L', rows: [['Inflammation & Coag', 3, 'Any', 'any']] },
  { test: '6228883', field: '9446639', name: 'Rheumatoid Factor, RA (Quantitative)', oldUnit: 'Index', labsmartUnit: 'IU/mL', unit: 'IU/mL', rows: [['Serology & Infection', 14, 'Any', 'any']] },
  { test: '6228949', field: '9446788', name: 'Free Triiodothyronine l, FT3', oldUnit: 'ng/mL', labsmartUnit: 'pg/mL', unit: 'pg/mL', rows: [['Thyroid & Hormones', 5, 'Any', 'any']] },
  { test: '6228950', field: '9446789', name: 'Free Thyroxine, FT4', oldUnit: 'ng/mL', labsmartUnit: 'pg/mL', unit: 'ng/dL', rows: [['Thyroid & Hormones', 6, 'Any', 'any']] },
  { test: '6228864', field: '9446610', name: 'Ammonia', oldUnit: 'mg/dL', labsmartUnit: 'µmol/L', unit: 'µmol/L', rows: [['Other Biochemistry', 9, 'Any', 'any']] },
  { test: '6228888', field: '9446646', name: 'Beta Human Chorionic Gonodotropin (HCG)', oldUnit: 'Index', labsmartUnit: 'mIU/mL', unit: 'mIU/mL', rows: [['Other Biochemistry', 11, 'Any', 'non_pregnant']] },
  { test: '6228841', field: '9446578', name: 'D-Dimer', oldUnit: 'mg/dL', labsmartUnit: 'μg FEU/mL', unit: 'µg/mL FEU', rows: [['Inflammation & Coag', 8, 'Any', 'any']] },
  { test: '6228859', field: '9446605', name: 'eGFR', oldUnit: 'mg/dL', labsmartUnit: 'ml/min/1.73m^2', unit: 'mL/min/1.73 m²', rows: [['Kidney & Electrolytes', 6, 'Any', 'any']] },
  { test: '6228967', field: '9446813', name: 'Serum Procalcitonin', oldUnit: 'mg/dL', labsmartUnit: 'ng/mL', unit: 'ng/mL', rows: [['Inflammation & Coag', 4, 'Any', 'any']] },
  { test: '6228876', field: '9446630', name: 'HBsAg', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 5, 'Any', 'any']] },
  // The source interpretation explicitly identifies this HCV assay as an
  // antibody test, distinguishing it from the separate quantitative RNA test.
  { test: '6228873', field: '9446625', name: 'Hepatitis C Virus, HCV', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', evidence: 'Absence of antibodies to the Hepatitis C virus', rows: [['Serology & Infection', 6, 'Any', 'any']] },
  { test: '6228752', field: '9446464', name: 'Plasmodium falciparum "Pf"', oldUnit: 'g/dL', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 11, 'Any', 'any']] },
  { test: '6228752', field: '9446465', name: 'Plasmodium vivax "Pv"', oldUnit: 'g/dL', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 11, 'Any', 'any']] },
  { test: '6228875', field: '9446629', name: 'VDRL', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 7, 'Any', 'any']] },
  { test: '6228886', field: '9446642', name: 'Dengue NS1 Antigen', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 8, 'Any', 'any']] },
  { test: '6228913', field: '9446678', name: 'Dengue IgM', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 9, 'Any', 'any']] },
  { test: '6228912', field: '9446677', name: 'Dengue IgG', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 10, 'Any', 'any']] },
  { test: '6228872', field: '9446623', name: 'HIV - 1', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 4, 'Any', 'any']] },
  { test: '6228872', field: '9446624', name: 'HIV - 2', oldUnit: 'Index', labsmartUnit: '', unit: '', kind: 'text', rows: [['Serology & Infection', 4, 'Any', 'any']] },
  { test: '6228809', field: '9446538', name: 'A/G Ratio', oldUnit: 'mg/dL', labsmartUnit: '', unit: 'Ratio', rows: [['Liver Function', 12, 'Any', 'any']] },
  { test: '6228801', field: '9446526', name: 'iCalcium', oldUnit: 'mg/dL', labsmartUnit: 'mmol/l', unit: 'mmol/L', rows: [['Kidney & Electrolytes', 14, 'Any', 'any']] },
  { test: '6228797', field: '9446518', name: 'BUN / Creatinine Ratio', oldUnit: 'mg/dL', labsmartUnit: '', unit: 'Ratio', rows: [['Kidney & Electrolytes', 17, 'Any', 'any']] },
] as const;

export function buildCatalogUnitPlan(workbook: any, catalog: any) {
  return mappings.map(mapping => {
    const tests = catalog.tests.filter((test: any) => test.id === mapping.test);
    const fields = tests[0]?.parameters?.filter((field: any) => field.id === mapping.field && field.name === mapping.name) || [];
    const field = fields[0];
    const exportedUnit = field?.rowCells?.length >= 5 ? field.rowCells[3] : field?.rowCells?.[0];
    if (tests.length !== 1 || fields.length !== 1 || normalizedUnit(exportedUnit) !== normalizedUnit(mapping.labsmartUnit)) throw new Error(`Labsmart identity or unit changed: ${mapping.test}/${mapping.field}`);
    if ('evidence' in mapping && !JSON.stringify(tests[0].detailTables || []).includes(mapping.evidence)) throw new Error(`Labsmart assay evidence changed: ${mapping.test}/${mapping.field}`);
    const ranges = mapping.rows.map(([sheet, number, gender, clinicalContext]) => {
      const rows = workbook.rows.filter((row: any) => row.sheet === sheet && row.row === number);
      if (rows.length !== 1) throw new Error(`Workbook row is missing or ambiguous: ${sheet}/${number}`);
      const row = rows[0];
      const isText = 'kind' in mapping && mapping.kind === 'text';
      if (isText ? !String(row.unit || '').toLowerCase().startsWith('qualitative') : normalizedUnit(row.unit) !== normalizedUnit(mapping.unit)) throw new Error(`Workbook unit mismatch: ${row.name}`);
      const population = `${row.name} ${row.population || ''}`;
      const expectedGender = /\bfemale\b/i.test(population) ? 'Female' : /\bmale\b/i.test(population) ? 'Male' : 'Any';
      const expectedContext = /non-pregnant/i.test(population) ? 'non_pregnant' : 'any';
      if (expectedGender !== gender || expectedContext !== clinicalContext) throw new Error(`Workbook population mismatch: ${row.name}`);
      if (isText) {
        if (!['Negative', 'Non-reactive'].includes(row.reference)) throw new Error(`Unsupported qualitative reference: ${row.name}`);
        const metadata = { selectType: 'text', minAgeUnit: 'Years', maxAgeUnit: 'Years', clinicalContext, displayRange: row.reference, textualNormal: row.reference, sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: sheet, sourceRow: number, sourceName: row.name, sourceReference: row.reference, sourceUnit: row.unit, sourcePopulation: row.population, sourceSpecimen: row.specimen, sourceNote: row.notes, sourceLabsmartField: mapping.field, sourceLabsmartUnit: exportedUnit };
        return { gender, minAge: 0, maxAge: 1000, lowerBound: 0, upperBound: 0, textualNormal: JSON.stringify(metadata) };
      }
      const numericReference = String(row.reference).replace(/(?<=\d),(?=\d{3}\b)/g, '');
      const interval = numericReference.match(/^\s*(?:Approx\.\s*)?(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*$/i);
      const threshold = String(row.reference).match(/^\s*(<|>|≤|≥|<=|>=)\s*(\d+(?:\.\d+)?)\s*$/);
      if (!interval && !threshold) throw new Error(`Unsupported workbook reference: ${row.name}`);
      const upperLimit = threshold ? ['<', '<=', '≤'].includes(threshold[1]) : false;
      const lowerBound = interval ? Number(interval[1]) : upperLimit ? 0 : Number(threshold![2]);
      const upperBound = interval ? Number(interval[2]) : upperLimit ? Number(threshold![2]) : 0;
      if (!Number.isFinite(lowerBound) || !Number.isFinite(upperBound) || (interval && lowerBound > upperBound)) throw new Error(`Invalid workbook reference: ${row.name}`);
      const operators = threshold ? upperLimit ? { lowerOperator: 'none', upperOperator: threshold[1] === '<' ? 'lt' : 'lte' } : { lowerOperator: threshold[1] === '>' ? 'gt' : 'gte', upperOperator: 'none' } : {};
      const metadata = { selectType: 'numeric_range', minAgeUnit: 'Years', maxAgeUnit: 'Years', clinicalContext, displayRange: row.reference, ...operators, sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: sheet, sourceRow: number, sourceName: row.name, sourceReference: row.reference, sourceUnit: row.unit, sourcePopulation: row.population, sourceSpecimen: row.specimen, sourceNote: row.notes, sourceLabsmartField: mapping.field, sourceLabsmartUnit: exportedUnit };
      return { gender, minAge: 18, maxAge: 1000, lowerBound, upperBound, textualNormal: JSON.stringify(metadata) };
    });
    return { code: `LS_${mapping.test}`, fieldId: mapping.field, parameter: mapping.name, oldUnit: mapping.oldUnit, unit: mapping.unit, sourceUnit: exportedUnit, ranges };
  });
}

export async function inspectCatalogUnitPlan(db: PrismaClient, plan: ReturnType<typeof buildCatalogUnitPlan>) {
  const tests = await db.investigation.findMany({ where: { code: { in: plan.map(p => p.code) } }, include: { parameters: { include: { _count: { select: { ranges: true } } } } } });
  return plan.map(item => {
    const test = tests.find(t => t.code === item.code);
    const params = test?.parameters.filter(p => p.name === item.parameter) || [];
    const p = params[0];
    const status = params.length !== 1 ? 'identity-mismatch' : p._count.ranges ? 'existing-ranges-preserved' : p.unit !== item.oldUnit ? 'unit-changed' : 'ready';
    return { code: item.code, parameter: item.parameter, parameterId: p?.id || null, oldUnit: p?.unit || null, newUnit: item.unit, status, ranges: p?._count.ranges ?? null };
  });
}

export async function applyCatalogUnitPlan(db: PrismaClient, plan: ReturnType<typeof buildCatalogUnitPlan>) {
  return db.$transaction(async tx => {
    let applied = 0, skipped = 0;
    for (const item of plan) {
      const test = await tx.investigation.findUnique({ where: { code: item.code }, include: { parameters: { include: { ranges: true } } } });
      const params = test?.parameters.filter(p => p.name === item.parameter) || [];
      if (params.length !== 1) throw new Error(`Catalog identity changed: ${item.code}/${item.parameter}`);
      const p = params[0];
      if (p.ranges.length) { skipped++; continue; }
      if (p.unit !== item.oldUnit) throw new Error(`Catalog unit changed: ${item.code}/${item.parameter}`);
      await tx.testParameter.update({ where: { id: p.id }, data: { unit: item.unit, ranges: { create: item.ranges } } });
      applied++;
    }
    return { applied, skipped };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 });
}
