import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema); process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const source = process.argv.find(arg => arg.endsWith('.json')); if (!source) throw new Error('Provide Labsmart export');
const db = new PrismaClient();
try {
  for (const [code, name, unit] of [['LS_6228891', 'Total PSA', 'Index'], ['LS_6228953', 'Alfa Fetoprotein, AFP', 'ng/mL']]) await db.investigation.create({ data: { code, name, department: 'Synthetic', specimen: 'Serum', container: 'Synthetic', rate: 0, parameters: { create: [{ code: `${code}_P`, name, unit, inputType: 'numeric' }] } } });
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-qualified-reference-ranges.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const applied = run(); assert.equal(applied.status, 0, applied.stderr); assert.equal(JSON.parse(applied.stdout).applied, 2);
  const test = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228891' }, include: { parameters: true } });
  assert.equal(test.parameters[0].unit, 'ng/mL');
  const patient = await db.patient.create({ data: { uhid: 'QUALIFIED-SYNTHETIC', fullName: 'Synthetic reference patient', age: 30, ageYears: 30, gender: 'Male', mobile: '' } });
  const doctor = await db.doctor.create({ data: { name: 'Synthetic doctor', specialty: 'General', mobile: '' } });
  const record = await db.case.create({ data: { billNumber: 'QUALIFIED-SYNTHETIC', uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: [{ testId: test.id, testCode: test.code, testName: test.name, department: test.department, specimen: test.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] } } });
  const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
  const { prisma } = await import('../src/core/database/prisma.client.js');
  try {
    await PathologyService.saveResults(record.id, [{ parameterId: test.parameters[0].id, value: '9', unit: 'ng/mL' }]);
    const row: any = (await PathologyService.getResultsWorksheet(record.id)).tests[0].parameters[0];
    assert.equal(row.flag, 'UNSPECIFIED'); assert.equal(row.referenceInterval, 'Often <4'); assert.equal(row.matchedRange.referenceOnly, true);
    const saved: any = JSON.parse((await db.clinicalResult.findUniqueOrThrow({ where: { caseId: record.id } })).parameterValues);
    assert.equal(saved[0].flag, 'UNSPECIFIED'); assert.equal(saved[0].referenceInterval, 'Often <4');
  } finally { await prisma.$disconnect(); }
  const repeat = run(); assert.equal(repeat.status, 0, repeat.stderr); assert.equal(JSON.parse(repeat.stdout).skipped, 2);
  console.log('Qualified workbook references remain visible without automatic normal/abnormal flags');
} finally { await db.$disconnect(); }
