import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
try {
  const suffix = Date.now().toString();
  const doctor = await prisma.doctor.create({ data: { id: `delta-doc-${suffix}`, name: 'Synthetic Doctor', specialty: 'General', mobile: '' } });
  const tests = [];
  for (const n of ['one', 'two']) tests.push(await prisma.investigation.create({ data: { code: `DELTA_${n}_${suffix}`, name: `Synthetic ${n}`, department: 'Synthetic', specimen: 'Synthetic', container: 'Synthetic', rate: 0, parameters: { create: { code: 'DUPLICATE', name: `Synthetic ${n}`, unit: 'mg/dL' } } }, include: { parameters: true } }));
  async function scenario(n: string, previous: any[], currentTests = tests) {
    const patient = await prisma.patient.create({ data: { uhid: `DELTA_${n}_${suffix}`, fullName: 'Synthetic Delta Patient', age: 30, gender: 'Female', mobile: '' } });
    const items = currentTests.map(test => ({ testId: test.id, testCode: test.code, testName: test.name, department: test.department, specimen: test.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }));
    await prisma.case.create({ data: { billNumber: `DELTA_OLD_${n}_${suffix}`, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Signed Off', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: items }, clinicalResult: { create: { isAuthorized: true, parameterValues: JSON.stringify(previous) } } } });
    const current = await prisma.case.create({ data: { billNumber: `DELTA_NEW_${n}_${suffix}`, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Results Entered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: items }, clinicalResult: { create: { parameterValues: JSON.stringify(currentTests.map((test, i) => ({ parameterId: test.parameters[0].id, testId: test.id, code: 'DUPLICATE', value: i ? '5' : '1,200', unit: 'mg/dL' }))) } } } });
    if (n === 'identified') await prisma.case.create({ data: { billNumber: `DELTA_FUTURE_${suffix}`, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Signed Off', createdAt: new Date(Date.now() + 60000), grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: items }, clinicalResult: { create: { isAuthorized: true, parameterValues: JSON.stringify([{ parameterId: tests[0].parameters[0].id, code: 'DUPLICATE', value: '999', unit: 'mg/dL' }]) } } } });
    const worksheet = await PathologyService.getResultsWorksheet(current.id);
    return currentTests.map(test => worksheet.tests.find(t => t.testId === test.id)!.parameters[0] as any);
  }
  const identified = await scenario('identified', [{ parameterId: tests[0].parameters[0].id, code: 'DUPLICATE', value: '1,000', unit: 'mg/dL' }, { parameterId: tests[1].parameters[0].id, code: 'DUPLICATE', value: '10', unit: 'mg/dL' }]);
  assert.equal(identified[0].previousValue, '1,000'); assert.equal(identified[0].deltaPercentage, 20); assert.equal(identified[0].deltaAlert, false);
  assert.equal(identified[1].previousValue, '10'); assert.equal(identified[1].deltaPercentage, 50); assert.equal(identified[1].deltaAlert, true);
  const ambiguous = await scenario('ambiguous', [{ code: 'DUPLICATE', value: '10', unit: 'mg/dL' }]);
  assert.ok(ambiguous.every(p => p.previousValue === null && p.deltaPercentage === null));
  const foreign = await scenario('foreign', [{ parameterId: tests[1].parameters[0].id, code: 'DUPLICATE', value: '10', unit: 'mg/dL' }], [tests[0]]);
  assert.equal(foreign[0].previousValue, null);
  const legacy = await scenario('legacy', [{ code: 'DUPLICATE', value: '1,000', unit: 'mg/dL' }], [tests[0]]);
  assert.equal(legacy[0].deltaPercentage, 20);
  console.log('Delta checks use unique parameter identity and reject ambiguous or foreign results');
} finally { await prisma.$disconnect(); }
