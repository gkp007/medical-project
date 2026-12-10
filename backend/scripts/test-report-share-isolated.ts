import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import jwt from 'jsonwebtoken';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-auth-secret-not-used-outside-tests';
process.env.REPORT_SHARE_SECRET = 'isolated-share-secret-distinct-and-long-enough';
process.env.PUBLIC_REPORT_BASE_URL = 'http://127.0.0.1:5178';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { createApp } = await import('../src/app.js');
const server = createApp().listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as any).port}/api/v1`;
const staff = jwt.sign({ userId: 'synthetic', username: 'synthetic', role: 'SUPER_ADMIN', isOwner: true }, process.env.JWT_SECRET);
async function call(method: string, path: string, body?: unknown, auth?: string) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const type = response.headers.get('content-type') || '';
  return { status: response.status, type, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
}
try {
  const signed = await prisma.case.findFirst({ where: { reportStatus: 'Signed Off', clinicalResult: { is: { isAuthorized: true, qrVerificationId: { not: null } } } }, select: { id: true, clinicalResult: { select: { qrVerificationId: true } } } });
  assert.ok(signed?.clinicalResult?.qrVerificationId, 'Run the isolated lifecycle test first');
  await prisma.clinicSetting.upsert({ where: { id: 'clinic_default' }, update: { smtpPassword: 'isolated-secret-must-not-be-returned' }, create: { id: 'clinic_default', smtpPassword: 'isolated-secret-must-not-be-returned' } });
  const settings = await call('GET', '/settings', undefined, staff);
  assert.equal(settings.status, 200);
  assert.equal(Object.hasOwn((settings.data as any).data, 'smtpPassword'), false);
  const report = await call('GET', `/pathology/cases/${signed.id}/report`, undefined, staff);
  assert.equal(report.status, 200);
  assert.equal(Object.hasOwn((report.data as any).data.clinic, 'smtpPassword'), false);
  const receipt = await call('GET', `/cases/${signed.id}/printable-bill`, undefined, staff);
  assert.equal(receipt.status, 200);
  assert.equal(Object.hasOwn((receipt.data as any).data.clinic, 'smtpPassword'), false);
  assert.equal((await call('GET', `/cases/public/report/${signed.id}`)).status, 401);
  assert.equal((await call('GET', '/cases/public/track?query=1')).status, 401);
  assert.equal((await call('POST', `/pathology/cases/${signed.id}/share-link`)).status, 401);
  const created = await call('POST', `/pathology/cases/${signed.id}/share-link`, undefined, staff);
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const shareUrl = new URL((created.data as any).data.url);
  assert.equal(shareUrl.pathname, '/shared-report');
  assert.equal(shareUrl.search, '');
  const token = shareUrl.hash.slice(1);
  const valid = await call('POST', '/pathology/shared-report', { token });
  assert.equal(valid.status, 200); assert.ok(valid.type.includes('application/pdf')); assert.equal((valid.data as Buffer).subarray(0, 5).toString(), '%PDF-');
  assert.equal((await call('POST', '/pathology/shared-report', { token: `${token}x` })).status, 404);
  const expired = jwt.sign({ snapshot: signed.clinicalResult.qrVerificationId, exp: Math.floor(Date.now() / 1000) - 1 }, process.env.REPORT_SHARE_SECRET, { subject: signed.id, issuer: 'aastha-lis-report-share', audience: 'patient-report-download', algorithm: 'HS256' });
  assert.equal((await call('POST', '/pathology/shared-report', { token: expired })).status, 404);
  await prisma.clinicalResult.update({ where: { caseId: signed.id }, data: { isAuthorized: false } });
  try { assert.equal((await call('POST', '/pathology/shared-report', { token })).status, 404); }
  finally { await prisma.clinicalResult.update({ where: { caseId: signed.id }, data: { isAuthorized: true } }); }
  console.log('Signed report sharing, expiry, tampering, revocation and public-route checks passed');
} finally {
  await prisma.clinicSetting.updateMany({ where: { id: 'clinic_default', smtpPassword: 'isolated-secret-must-not-be-returned' }, data: { smtpPassword: null } });
  await new Promise<void>(resolve => server.close(() => resolve()));
  await prisma.$disconnect();
}
