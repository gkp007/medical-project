import { readFileSync } from 'node:fs';
import { buildCatalogUnitPlan } from '../src/shared/clinical/catalogUnitMigration.js';

const sourcePath = process.argv.find(arg => arg.endsWith('.json'));
if (!sourcePath) throw new Error('Provide Labsmart catalog export');
const read = (name: string) => JSON.parse(readFileSync(`../docs/${name}`, 'utf8'));
const workbook = read('reference-workbook-extract.json');
const catalog = JSON.parse(readFileSync(sourcePath, 'utf8'));
const basePath = process.argv.find(arg => arg.startsWith('--base-preview='))?.slice('--base-preview='.length);
if (!basePath) throw new Error('Provide --base-preview=<read-only workbook import preview>');
const base = JSON.parse(readFileSync(basePath, 'utf8'));
const additional = read('workbook-additional-ranges-staged.json');
const limits = read('workbook-decision-limits-staged.json');
const cbc = read('cbc-master-migration-preview.json');
const references = new Map<string, Array<{ plan: string; code: string }>>();
function add(sheet: string, row: number, plan: string, code: string) {
  if (!sheet || !Number.isInteger(row)) return;
  const key = `${sheet}/${row}`;
  const items = references.get(key) || [];
  if (!items.some(item => item.plan === plan && item.code === code)) items.push({ plan, code });
  references.set(key, items);
}
for (const item of base.plan || []) for (const range of item.intervals || []) {
  const meta = JSON.parse(range.textualNormal || '{}'); add(meta.sourceSheet, meta.sourceRow, 'base-workbook', item.testCode);
}
for (const item of additional.plan || []) if (item.status === 'staged') for (const range of item.ranges || []) add(range.sourceSheet, range.sourceRow, 'additional-workbook', item.code);
for (const item of limits.plan || []) if (item.existingRanges === 0) add(item.sourceSheet, item.sourceRow, 'decision-limits', item.code);
for (const item of buildCatalogUnitPlan(workbook, catalog)) for (const range of item.ranges) {
  const meta = JSON.parse(range.textualNormal || '{}'); add(meta.sourceSheet, meta.sourceRow, 'catalog-unit-migration', item.code);
}
for (const item of cbc.plan || []) for (const range of item.ranges || []) {
  const meta = JSON.parse(range.textualNormal || '{}'); add(meta.sourceSheet, meta.sourceRow, 'cbc-master', item.code);
}
const absoluteFields: Array<[string, string]> = [['9446446', 'Absolute neutrophil count (ANC)'], ['9446447', 'Absolute lymphocyte count'], ['9446448', 'Absolute eosinophil count'], ['9446449', 'Absolute monocyte count']];
for (const [fieldId, name] of absoluteFields) {
  const field = catalog.tests.find((test: any) => test.id === '6228740')?.parameters?.find((p: any) => p.id === fieldId);
  const sources = workbook.rows.filter((row: any) => row.sheet === 'CBC & Haematology' && row.name === name);
  if (!field || sources.length !== 1) throw new Error(`Absolute CBC source identity mismatch: ${fieldId}`);
  add(sources[0].sheet, sources[0].row, 'cbc-absolute-master-requires-priced-target', `CBCABS_6228740_${fieldId}`);
}
const hba1c = catalog.tests.find((test: any) => test.id === '6228808')?.parameters?.find((field: any) => field.id === '9446536' && field.name === 'HbA1c' && field.rowCells?.[3] === '%');
const aso = catalog.tests.find((test: any) => test.id === '6228882')?.parameters?.find((field: any) => field.id === '9446638' && field.name.trim() === 'Antistreptolysin O, ASO Titer' && field.rowCells?.[0] === 'IU/mL');
const asoRows = workbook.rows.filter((row: any) => row.sheet === 'Serology & Infection' && row.row === 13 && row.reference === 'Lab-specific; often <200');
if (!aso || asoRows.length !== 1) throw new Error('ASO source identity mismatch');
add(asoRows[0].sheet, asoRows[0].row, 'aso-age-ranges-staged', 'LS_6228882_9446638');
const hba1cRows = workbook.rows.filter((row: any) => row.sheet === 'Diabetes & Glucose' && row.name === 'HbA1c' && row.reference === '<5.7' && row.population === 'Adults');
if (!hba1c || hba1cRows.length !== 1) throw new Error('HbA1c source identity mismatch');
add(hba1cRows[0].sheet, hba1cRows[0].row, 'hba1c-master-requires-priced-target', 'HBA1C_6228808_9446536');
const uricAlias = workbook.rows.filter((row: any) => row.sheet === 'Other Biochemistry' && row.name === 'Uric acid' && row.reference === 'See sex-specific KFT entries');
if (uricAlias.length !== 1 || !references.get('Kidney & Electrolytes/7')?.length || !references.get('Kidney & Electrolytes/8')?.length) throw new Error('Uric acid cross-reference mismatch');
for (const rowNumber of [7, 8]) for (const target of references.get(`Kidney & Electrolytes/${rowNumber}`) || []) add(uricAlias[0].sheet, uricAlias[0].row, `cross-reference:${target.plan}`, target.code);
const rows = workbook.rows.map((row: any) => ({ sheet: row.sheet, row: row.row, name: row.name, reference: row.reference, unit: row.unit, population: row.population, plans: references.get(`${row.sheet}/${row.row}`) || [] }));
console.log(JSON.stringify({ description: 'Source-row coverage by staged migration plans. Mapping does not mean a range is applied or clinically verified.', rowsTotal: rows.length, rowsMapped: rows.filter((r: any) => r.plans.length).length, rowsUnmapped: rows.filter((r: any) => !r.plans.length).length, rows }, null, 2));
