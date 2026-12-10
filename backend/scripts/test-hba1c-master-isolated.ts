import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const exportPath = process.argv.find(arg => arg.endsWith('.json'));
if (!exportPath) throw new Error('Provide Labsmart catalog export');
const { prisma } = await import('../src/core/database/prisma.client.js');
const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
try {
  const test = await prisma.investigation.create({ data: { code: 'SYNTH_HBA1C', name: 'HbA1c synthetic', department: 'Laboratory', specimen: 'EDTA whole blood', container: 'EDTA', rate: 100 } });
  const patient = await prisma.patient.create({ data: { uhid: 'HBA1C-SYNTHETIC', fullName: 'Synthetic patient', mobile: '', age: 30, ageYears: 30, gender: 'Female' } });
  const doctor = await prisma.doctor.create({ data: { id: 'hba1c-synthetic-doctor', name: 'Synthetic doctor', specialty: 'General', mobile: '' } });
  const legacy = { parameterId: `${test.id}_6228808_9446536`, testId: test.id, testName: test.name, code: 'HbA1c', name: 'HbA1c', value: '5.6', unit: '%', flag: 'NORMAL', referenceInterval: 'historic', isIncluded: true };
  async function createCase(billNumber: string, authorized: boolean) {
    return prisma.case.create({ data: { billNumber, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: authorized ? 'Signed Off' : 'Results Entered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: [{ testId: test.id, testCode: test.code, testName: test.name, department: test.department, specimen: test.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] }, clinicalResult: { create: { isAuthorized: authorized, parameterValues: JSON.stringify([legacy]) } } } });
  }
  const draft = await createCase('HBA1C-DRAFT', false), signed = await createCase('HBA1C-SIGNED', true);
  const invoke = (apply: boolean) => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/prepare-hba1c-master.ts', exportPath, '--target-code=SYNTH_HBA1C', ...(apply ? ['--apply'] : [])], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const preview = invoke(false); assert.equal(preview.status, 0, preview.stderr);
  assert.equal((await prisma.testParameter.count({ where: { investigationId: test.id } })), 0);
  const applied = invoke(true); assert.equal(applied.status, 0, applied.stderr);
  const rows = (await PathologyService.getResultsWorksheet(draft.id)).tests[0].parameters;
  assert.equal(rows.length, 2); assert.equal(rows[0].value, '5.6'); assert.equal(rows[0].referenceInterval, '<5.7'); assert.equal(rows[0].flag, 'NORMAL');
  await prisma.patient.update({ where: { id: patient.id }, data: { age: 17, ageYears: 17 } });
  assert.equal((await PathologyService.getResultsWorksheet(draft.id)).tests[0].parameters[0].flag, 'UNSPECIFIED');
  await prisma.patient.update({ where: { id: patient.id }, data: { age: 18, ageYears: 18 } });
  assert.equal((await PathologyService.getResultsWorksheet(draft.id)).tests[0].parameters[0].flag, 'NORMAL');
  await PathologyService.saveResults(draft.id, [{ parameterId: rows[0].id, value: '5.7' }]);
  assert.equal((await PathologyService.getResultsWorksheet(draft.id)).tests[0].parameters[0].flag, 'HIGH');
  assert.equal((await PathologyService.getResultsWorksheet(signed.id)).tests[0].parameters[0].referenceInterval, 'historic');
  assert.notEqual(invoke(true).status, 0, 'Repeat migration must refuse to overwrite the master');
  console.log('HbA1c master: source identity, adult threshold, legacy draft and signed snapshot passed');
} finally { await prisma.$disconnect(); }
