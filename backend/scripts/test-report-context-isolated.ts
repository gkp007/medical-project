import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL!); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-test-secret-not-used-outside-this-process';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { createApp } = await import('../src/app.js');
const server = createApp().listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as any).port}/api/v1`;
const suffix = randomUUID();
try {
  const patient = await prisma.patient.create({ data: { uhid: `CTX-${suffix}`, fullName: 'Synthetic context patient', mobile: '' } });
  const other = await prisma.patient.create({ data: { uhid: `OTHER-${suffix}`, fullName: 'Other synthetic patient', mobile: '' } });
  const doctor = await prisma.doctor.create({ data: { name: 'Synthetic context doctor', specialty: 'General', mobile: '' } });
  const reviewer = await prisma.user.create({ data: { username: `context-${suffix}`, email: `context-${suffix}@example.invalid`, fullName: 'Synthetic reviewer', passwordHash: await bcrypt.hash('Only-for-isolated-test-312!', 10), canResultsEntry: true } });
  const restricted = await prisma.user.create({ data: { username: `restricted-${suffix}`, email: `restricted-${suffix}@example.invalid`, fullName: 'Synthetic restricted user', passwordHash: await bcrypt.hash('Only-for-isolated-test-312!', 10), canResultsEntry: false } });
  const makeCase = (bill: string, who: typeof patient, date: string, branch: string, signed: boolean) => prisma.case.create({ data: { billNumber: `${bill}-${suffix}`, uhid: who.uhid, patientId: who.id, doctorId: doctor.id, branchId: branch, modality: 'LAB', reportStatus: signed ? 'Signed Off' : 'Registered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, createdAt: new Date(date), ...(signed ? { clinicalResult: { create: { isAuthorized: true, parameterValues: '[]' } } } : {}) } });
  const prior = await makeCase('PRIOR', patient, '2026-01-01T00:00:00Z', 'main', true);
  await makeCase('OTHER', other, '2026-01-01T00:00:00Z', 'main', true);
  await makeCase('BRANCH', patient, '2026-01-01T00:00:00Z', 'other', true);
  await makeCase('UNSIGNED', patient, '2026-01-01T00:00:00Z', 'main', false);
  const current = await makeCase('CURRENT', patient, '2026-02-01T00:00:00Z', 'main', false);
  await makeCase('FUTURE', patient, '2026-03-01T00:00:00Z', 'main', true);
  const older = await makeCase('NEAR-OLDER', other, '2026-01-31T00:00:00Z', 'main', false);
  const newer = await makeCase('NEAR-NEWER', other, '2026-02-02T00:00:00Z', 'main', false);
  await makeCase('OTHER-BRANCH-NEAR', other, '2026-02-01T01:00:00Z', 'other', false);
  await prisma.auditLog.create({ data: { entityType: 'Case', entityId: current.id, action: 'RESULTS_SAVED', actorId: reviewer.id, actorName: reviewer.username, changes: '{"sensitive":"hidden"}' } });
  const login = async (username: string) => {
    const response = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'Only-for-isolated-test-312!' }) });
    return (await response.json() as any).data.token as string;
  };
  const endpoint = `${base}/pathology/cases/${current.id}/context`;
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers: { authorization: `Bearer ${await login(restricted.username)}` } })).status, 403);
  const response = await fetch(endpoint, { headers: { authorization: `Bearer ${await login(reviewer.username)}` } });
  assert.equal(response.status, 200);
  const result: any = await response.json();
  assert.deepEqual(result.data.priorReports.map((row: any) => row.id), [prior.id]);
  assert.deepEqual(result.data.activities.map((row: any) => row.action), ['RESULTS_SAVED']);
  assert.equal('changes' in result.data.activities[0], false);
  const adjacentResponse = await fetch(`${base}/pathology/cases/${current.id}/adjacent`, { headers: { authorization: `Bearer ${await login(reviewer.username)}` } });
  assert.equal(adjacentResponse.status, 200);
  const adjacent: any = await adjacentResponse.json();
  assert.equal(adjacent.data.older.id, older.id); assert.equal(adjacent.data.newer.id, newer.id);
  console.log('Report context: authenticated permissions, patient and branch isolation, signed history and audit redaction passed');
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await prisma.$disconnect();
}
