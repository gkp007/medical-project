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
  const cbc = await prisma.investigation.findUniqueOrThrow({ where: { code: 'CBC' } });
  const suffix = Date.now().toString();
  async function reference(label: string, age: number, ageUnit: string, gender: string) {
    const patient = await prisma.patient.create({ data: { uhid: `CBC_AGE_${label}_${suffix}`, fullName: 'Synthetic Patient', age, ageUnit, gender, mobile: '' } });
    const bill = await prisma.case.create({ data: { billNumber: `CBC_AGE_${label}_${suffix}`, uhid: patient.uhid, patientId: patient.id, doctorId: 'doc-self', modality: 'LAB', reportStatus: 'Registered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: [{ testId: cbc.id, testCode: cbc.code, testName: cbc.name, department: cbc.department, specimen: cbc.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] } } });
    return (await PathologyService.getResultsWorksheet(bill.id)).tests[0].parameters.find(p => p.code === 'CBC_6228737')!.referenceInterval;
  }
  assert.equal(await reference('newborn', 10, 'Days', 'Male'), '17 - 23');
  assert.equal(await reference('infant', 3, 'Months', 'Female'), '11.2 - 16.5');
  assert.equal(await reference('girl', 15, 'Years', 'Female'), '12 - 15');
  assert.equal(await reference('boy', 15, 'Years', 'Male'), 'Not specified');
  assert.equal(await reference('adult', 18, 'Years', 'Male'), '13.5 - 17.5');
  console.log('CBC worksheet uses age-specific fallback and adult workbook boundaries');
} finally { await prisma.$disconnect(); }
