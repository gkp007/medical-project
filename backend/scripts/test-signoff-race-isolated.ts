import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const db = new URL(process.env.DATABASE_URL || '');
db.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = db.toString();
process.env.NODE_ENV = 'test';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');

try {
  const prior = await prisma.case.findFirstOrThrow({ where: { reportStatus: 'Signed Off', clinicalResult: { is: { isAuthorized: true } } }, include: { clinicalResult: true } });
  const user = await prisma.user.findUniqueOrThrow({ where: { username: 'isolated-admin' } });
  const testCase = await prisma.case.create({ data: {
    billNumber: `RACE-${Date.now()}`, uhid: prior.uhid, patientId: prior.patientId, doctorId: prior.doctorId,
    modality: 'LAB', reportStatus: 'Results Entered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0,
    clinicalResult: { create: { parameterValues: prior.clinicalResult!.parameterValues, printSettings: prior.clinicalResult!.printSettings, interpretation: prior.clinicalResult!.interpretation } },
  } });

  let resume!: () => void, ready!: () => void;
  const paused = new Promise<void>(resolve => { ready = resolve; });
  const proceed = new Promise<void>(resolve => { resume = resolve; });
  const original = prisma.$transaction.bind(prisma);
  (prisma as any).$transaction = async (...args: any[]) => {
    ready();
    await proceed;
    return (original as any)(...args);
  };
  try {
    const signoff = PathologyService.authorizeReport(testCase.id, user.username, user.id);
    await paused;
    await prisma.clinicalResult.update({ where: { caseId: testCase.id }, data: { parameterValues: JSON.stringify([{ name: 'Synthetic changed result', value: '999', flag: 'CRITICAL_HIGH' }]) } });
    resume();
    await assert.rejects(signoff, /Report changed or was authorized/);
  } finally {
    resume();
    (prisma as any).$transaction = original;
  }
  const after = await prisma.case.findUniqueOrThrow({ where: { id: testCase.id }, include: { clinicalResult: true } });
  assert.equal(after.reportStatus, 'Results Entered');
  assert.equal(after.clinicalResult?.isAuthorized, false);
  assert.match(after.clinicalResult!.parameterValues, /Synthetic changed result/);
  assert.equal(await prisma.auditLog.count({ where: { entityId: testCase.id, action: 'RESULTS_AUTHORIZED' } }), 0);
  let resumePatient!: () => void, readyPatient!: () => void;
  const patientPaused = new Promise<void>(resolve => { readyPatient = resolve; });
  const patientProceed = new Promise<void>(resolve => { resumePatient = resolve; });
  (prisma as any).$transaction = async (...args: any[]) => {
    readyPatient();
    await patientProceed;
    return (original as any)(...args);
  };
  try {
    const signoff = PathologyService.authorizeReport(testCase.id, user.username, user.id);
    await patientPaused;
    await prisma.patient.update({ where: { id: testCase.patientId }, data: { age: 4, ageYears: 4, ageUnit: 'Years' } });
    resumePatient();
    await assert.rejects(signoff, /Patient information changed/);
  } finally {
    resumePatient();
    (prisma as any).$transaction = original;
  }
  assert.equal((await prisma.clinicalResult.findUniqueOrThrow({ where: { caseId: testCase.id } })).isAuthorized, false);
  const originalUpdate = prisma.case.updateMany.bind(prisma.case);
  let changed = false;
  (prisma.case as any).updateMany = async (...args: any[]) => {
    if (!changed) {
      changed = true;
      await prisma.clinicalResult.update({ where: { caseId: testCase.id }, data: { interpretation: 'Concurrent reference update' } });
    }
    return (originalUpdate as any)(...args);
  };
  try { await assert.rejects(() => PathologyService.markFinal(testCase.id), /saved, unsigned report/); }
  finally { (prisma.case as any).updateMany = originalUpdate; }
  assert.equal((await prisma.case.findUniqueOrThrow({ where: { id: testCase.id } })).reportStatus, 'Results Entered');
  console.log('Concurrent result changes correctly prevent signing the stale version');
} finally {
  await prisma.$disconnect();
}
