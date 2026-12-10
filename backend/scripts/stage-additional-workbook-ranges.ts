import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

// Explicit identities and documented conversions only. This command is read-only.
const mappings = [
  { code: 'LS_6228816', parameter: '25 Hydroxy (OH) Vitamin D', unit: 'ng/mL', sources: [['Iron & Vitamins', '25-OH Vitamin D', 'Any', 'any', 1]] },
  { code: 'LS_6228796', parameter: 'BUN', unit: 'mg/dL', sources: [['Kidney & Electrolytes', 'BUN', 'Any', 'any', 1]] },
  { code: 'LS_6228762', parameter: 'Patient Value', unit: 'seconds', sources: [['Inflammation & Coag', 'aPTT', 'Any', 'any', 1]] },
  { code: 'LS_6228761', parameter: 'Patient Value', unit: 'seconds', sources: [['Inflammation & Coag', 'PT', 'Any', 'any', 1]] },
  { code: 'LS_6228741', parameter: 'Erythrocyte sedimentation rate (Westergren)', unit: 'mm for 1st hour', sources: [['CBC & Haematology', 'ESR (Westergren, male)', 'Male', 'any', 1], ['CBC & Haematology', 'ESR (Westergren, female)', 'Female', 'any', 1]] },
  { code: 'LS_6228954', parameter: 'Prolactin', unit: 'ng/mL', sources: [['Thyroid & Hormones', 'Prolactin (male)', 'Male', 'any', 1], ['Thyroid & Hormones', 'Prolactin (female, non-pregnant)', 'Female', 'non_pregnant', 1]] },
  { code: 'LS_6228946', parameter: 'Serum Triiodothyronine, T3', unit: 'ng/mL', sources: [['Thyroid & Hormones', 'Total T3', 'Any', 'any', 0.01]] },
  { code: 'LS_6228947', parameter: 'Serum thyroxine, T4', unit: 'ng/mL', sources: [['Thyroid & Hormones', 'Total T4', 'Any', 'any', 10]] },
  { code: 'LS_6228790', parameter: 'VLDL Cholesterol', unit: 'mg/dL', sources: [['Lipid Profile', 'VLDL cholesterol', 'Any', 'any', 1]] },
  { code: 'LS_6228778', parameter: 'Serum Bilirubin (Indirect)', unit: 'mg/dl', sources: [['Liver Function', 'Indirect bilirubin', 'Any', 'any', 1]] },
] as const;
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const db = new PrismaClient();
try {
  const plan = [];
  for (const mapping of mappings) {
    const test = await db.investigation.findUnique({ where: { code: mapping.code }, include: { parameters: { include: { ranges: true } } } });
    const params = test?.parameters.filter(p => p.name === mapping.parameter && p.unit.toLowerCase() === mapping.unit.toLowerCase()) || [];
    if (params.length !== 1) { plan.push({ code: mapping.code, parameter: mapping.parameter, status: 'source-identity-or-unit-mismatch' }); continue; }
    const parameter = params[0];
    const ranges = mapping.sources.map(([sheet, name, gender, clinicalContext, factor]) => {
      const rows = workbook.rows.filter((r: any) => r.sheet === sheet && r.name === name);
      if (rows.length !== 1) throw new Error(`Workbook source mismatch: ${sheet}/${name}`);
      const row = rows[0];
      const matched = String(row.reference).match(/^\s*(?:(?:Approx\.|Calculated; commonly)\s*)?(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*$/i);
      if (!matched) throw new Error(`Workbook source requires review: ${name}`);
      const lower = Number((Number(matched[1]) * factor).toPrecision(12)), upper = Number((Number(matched[2]) * factor).toPrecision(12));
      const displayRange = factor === 1 && /^\s*(?:Approx\.|Calculated; commonly)/i.test(row.reference) ? row.reference : `${lower} - ${upper}`;
      return { gender, clinicalContext, minAge: 18, minAgeUnit: 'Years', maxAge: 1000, maxAgeUnit: 'Years', lowerBound: lower, upperBound: upper, displayRange, sourceWorkbook: 'Aastha_Blood_Test_Reference_Ranges.xlsx', sourceSheet: sheet, sourceRow: row.row, sourceReference: row.reference, sourceUnit: row.unit, sourceSpecimen: row.specimen, sourcePopulation: row.population, sourceNote: row.notes, conversionFactor: factor };
    });
    plan.push({ code: mapping.code, parameterId: parameter.id, parameter: parameter.name, unit: parameter.unit, existingRanges: parameter.ranges.length, status: parameter.ranges.length ? 'existing-range-do-not-overwrite' : 'staged', ranges });
  }
  console.log(JSON.stringify({ status: 'staged-only', reason: 'Requires a verified deployed evaluator and specimen/method review before application.', generatedAt: new Date().toISOString(), plan }, null, 2));
} finally { await db.$disconnect(); }
