import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-test-secret-not-used-outside-this-process';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { createApp } = await import('../src/app.js');
let message = '';
const sink = createServer(socket => {
  socket.write('220 localhost synthetic sink\r\n');
  let buffer = '', dataMode = false;
  socket.on('data', chunk => {
    buffer += chunk.toString('utf8');
    while (true) {
      if (dataMode) {
        const end = buffer.indexOf('\r\n.\r\n'); if (end < 0) return;
        message = buffer.slice(0, end); buffer = buffer.slice(end + 5); dataMode = false; socket.write('250 accepted\r\n'); continue;
      }
      const end = buffer.indexOf('\r\n'); if (end < 0) return;
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
      if (/^EHLO/i.test(line)) socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (/^AUTH PLAIN/i.test(line)) socket.write('235 authenticated\r\n');
      else if (/^DATA/i.test(line)) { dataMode = true; socket.write('354 end with dot\r\n'); }
      else if (/^QUIT/i.test(line)) { socket.write('221 bye\r\n'); socket.end(); }
      else socket.write('250 accepted\r\n');
    }
  });
});
let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined;
try {
  await prisma.clinicSetting.updateMany({ data: { smtpHost: null, smtpUser: null, smtpPassword: null } });
  await new Promise<void>(resolve => sink.listen(0, '127.0.0.1', resolve));
  process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_PORT = String((sink.address() as any).port); process.env.SMTP_USER = 'test@example.invalid'; process.env.SMTP_PASS = 'synthetic'; process.env.SMTP_ALLOW_INSECURE_TEST = 'true';
  server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(resolve => server!.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api/v1`;
  const login = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'isolated-admin', password: 'Only-for-isolated-test-312!' }) });
  const auth: any = await login.json(); assert.ok(auth.success && auth.data.token);
  const signed = await prisma.case.findFirstOrThrow({ where: { reportStatus: 'Signed Off', clinicalResult: { is: { isAuthorized: true } } } });
  const recipient = 'recipient@example.invalid';
  const response = await fetch(`${base}/pathology/cases/${signed.id}/email-report`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${auth.data.token}` }, body: JSON.stringify({ email: recipient }) });
  assert.equal(response.status, 200, JSON.stringify(await response.json()));
  assert.match(message, /Content-Type: application\/pdf/i); assert.match(message, /filename=lab-report\.pdf/i);
  assert.ok(await prisma.notificationLog.findFirst({ where: { recipient, subject: 'Laboratory report', status: 'SENT' } }));
  console.log('Email report API: signed report PDF accepted by loopback SMTP and logged');
} finally {
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  await new Promise<void>(resolve => sink.close(() => resolve()));
  await prisma.$disconnect();
}
