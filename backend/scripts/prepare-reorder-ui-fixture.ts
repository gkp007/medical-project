import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import bcrypt from 'bcryptjs';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = await import('../src/core/database/prisma.client.js');
try {
  await prisma.user.upsert({ where: { username: 'isolated-admin' }, update: {}, create: { username: 'isolated-admin', fullName: 'Synthetic Admin', email: 'isolated@example.invalid', passwordHash: await bcrypt.hash('Only-for-isolated-test-312!', 10), role: 'SUPER_ADMIN', isOwner: true, canBilling: true, canResultsEntry: true, canAuthorize: true, canAuditMaster: true } });
  await prisma.doctor.upsert({ where: { id: 'doc-self' }, update: {}, create: { id: 'doc-self', name: 'Self referral', specialty: 'General', mobile: '' } });
  const test = await prisma.investigation.findUniqueOrThrow({ where: { code: 'REORDER-SYNTHETIC' } });
  await prisma.testParameter.updateMany({ where: { investigationId: test.id, code: 'REORDER_D' }, data: { sortOrder: 10 } });
  const patient = await prisma.patient.findUniqueOrThrow({ where: { uhid: 'REORDER-SYNTHETIC' } });
  const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: 'reorder-doctor' } });
  const record = await prisma.case.create({ data: { billNumber: `UI-REORDER-${Date.now()}`, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Registered', grossAmount: 1, netPayable: 1, paidAmount: 0, balanceDue: 1, items: { create: [{ testId: test.id, testCode: test.code, testName: test.name, department: test.department, specimen: test.specimen, rate: 1, netAmount: 1, deliveryTime: new Date() }] } } });
  console.log(JSON.stringify({ caseId: record.id, testId: test.id, schema: marker.schema }));
} finally { await prisma.$disconnect(); }
