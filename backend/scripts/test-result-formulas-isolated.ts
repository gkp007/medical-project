import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ClinicalFormulaEngine } from '../src/shared/clinical/formulaEngine.js';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
try {
  const duplicateFormula1 = { code: 'DUP', formula: 'A / B', isCalculated: true };
  const duplicateFormula2 = { code: 'DUP', formula: 'A * B', isCalculated: true };
  const order = ClinicalFormulaEngine.resolveEvaluationOrder([duplicateFormula1, duplicateFormula2]);
  assert.equal(order.length, 2); assert.ok(order.includes(duplicateFormula1) && order.includes(duplicateFormula2));
  const suffix = Date.now().toString();
  const test = await prisma.investigation.create({ data: { code: `FORMULA_${suffix}`, name: 'Synthetic Formula Panel', department: 'Synthetic', specimen: 'Synthetic', container: 'Synthetic', rate: 0, parameters: { create: [
    { code: 'A', name: 'Input A', unit: '', sortOrder: 1 }, { code: 'B', name: 'Input B', unit: '', sortOrder: 2 },
    { code: 'R', name: 'Ratio', unit: '', sortOrder: 3, formula: 'A / B', isCalculated: true },
    { code: 'CHAIN', name: 'Chained result', unit: '', sortOrder: 4, formula: 'R * 2', isCalculated: true },
  ] } }, include: { parameters: true } });
  const other = await prisma.investigation.create({ data: { code: `FORMULA_DUP_${suffix}`, name: 'Synthetic Duplicate', department: 'Synthetic', specimen: 'Synthetic', container: 'Synthetic', rate: 0, parameters: { create: { code: 'A', name: 'Other A', unit: '' } } }, include: { parameters: true } });
  const patient = await prisma.patient.create({ data: { uhid: `FORMULA_${suffix}`, fullName: 'Synthetic Formula Patient', age: 30, ageYears: 30, gender: 'Female', mobile: '' } });
  const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: 'doc-self' } });
  async function createCase(billNumber: string, includeOther: boolean) {
    const investigations = includeOther ? [test, other] : [test];
    return prisma.case.create({ data: { billNumber, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Registered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: investigations.map(item => ({ testId: item.id, testCode: item.code, testName: item.name, department: item.department, specimen: item.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() })) } } });
  }
  const normalCase = await createCase(`FORMULA_${suffix}`, false);
  const values = (a: string, b: string) => test.parameters.map(p => ({ parameterId: p.id, code: p.code, value: p.code === 'A' ? a : p.code === 'B' ? b : '999', unit: '' }));
  const save = async (a: string, b: string) => {
    await PathologyService.saveResults(normalCase.id, values(a, b));
    const worksheet = await PathologyService.getResultsWorksheet(normalCase.id);
    return worksheet.tests[0].parameters as any[];
  };
  let rows = await save('10', '2');
  assert.equal(Number(rows.find(p => p.code === 'R').value), 5);
  assert.equal(Number(rows.find(p => p.code === 'CHAIN').value), 10);
  rows = await save('10', '');
  assert.equal(rows.find(p => p.code === 'R').value, ''); assert.equal(rows.find(p => p.code === 'CHAIN').value, '');
  rows = await save('10abc', '2');
  assert.equal(rows.find(p => p.code === 'R').value, '');
  rows = await save('1,000', '2');
  assert.equal(Number(rows.find(p => p.code === 'R').value), 500);
  const ambiguousCase = await createCase(`FORMULA_DUP_${suffix}`, true);
  await assert.rejects(() => PathologyService.saveResults(ambiguousCase.id, [{ code: 'A', value: '10', unit: '' }]), /ambiguous/);
  await PathologyService.saveResults(ambiguousCase.id, [...values('10', '2'), { parameterId: other.parameters[0].id, code: 'A', value: '50', unit: '' }]);
  const ambiguous = await PathologyService.getResultsWorksheet(ambiguousCase.id);
  assert.equal((ambiguous.tests.find(t => t.testId === test.id)!.parameters as any[]).find(p => p.code === 'R').value, '');
  console.log('Formula dependencies, stale values, invalid numbers and duplicate-code isolation passed');
} finally { await prisma.$disconnect(); }
