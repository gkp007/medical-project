import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = await import('../src/core/database/prisma.client.js');
try {
  const suffix = Date.now().toString();
  const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: 'doc-self' } });
  const patient = await prisma.patient.create({ data: { uhid: `UI-${suffix}`, fullName: 'Synthetic UI Payments', age: 30, ageYears: 30, gender: 'Female', mobile: '' } });
  const due = await prisma.case.create({ data: { billNumber: `UI-DUE-${suffix}`, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Registered', paymentStatus: 'Due', grossAmount: 200, netPayable: 200, paidAmount: 0, balanceDue: 200, allowDue: true } });
  const pending = await prisma.case.create({ data: { billNumber: `UI-REFUND-${suffix}`, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Cancelled', paymentStatus: 'Refund Pending', grossAmount: 100, netPayable: 100, paidAmount: 100, balanceDue: 0, payments: { create: { receiptNumber: `UI-REC-${suffix}`, amount: 100, mode: 'Cash', receivedBy: 'Synthetic staff' } } } });
  console.log(JSON.stringify({ schema: marker.schema, dueBill: due.billNumber, refundBill: pending.billNumber }));
} finally { await prisma.$disconnect(); }
