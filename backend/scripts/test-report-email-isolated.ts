import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
delete process.env.SMTP_HOST; delete process.env.SMTP_USER; delete process.env.SMTP_PASS; delete process.env.SMTP_PORT;
const { prisma } = await import('../src/core/database/prisma.client.js');
const { EmailService } = await import('../src/shared/email/email.service.js');
let rawMessage = '';
const sink = createServer(socket => {
  socket.write('220 localhost test sink\r\n');
  let buffer = '', dataMode = false;
  socket.on('data', chunk => {
    buffer += chunk.toString('utf8');
    while (true) {
      if (dataMode) {
        const end = buffer.indexOf('\r\n.\r\n'); if (end < 0) return;
        rawMessage = buffer.slice(0, end); buffer = buffer.slice(end + 5); dataMode = false; socket.write('250 accepted\r\n'); continue;
      }
      const end = buffer.indexOf('\r\n'); if (end < 0) return;
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
      if (/^EHLO/i.test(line)) socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (/^AUTH PLAIN/i.test(line)) socket.write('235 authenticated\r\n');
      else if (/^(MAIL FROM|RCPT TO)/i.test(line)) socket.write('250 accepted\r\n');
      else if (/^DATA/i.test(line)) { dataMode = true; socket.write('354 end with dot\r\n'); }
      else if (/^QUIT/i.test(line)) { socket.write('221 bye\r\n'); socket.end(); }
      else socket.write('250 ok\r\n');
    }
  });
});
try {
  // The isolated UI may have created test clinic settings. Clear its SMTP
  // fields so this test can never contact a configured external mail server.
  await prisma.clinicSetting.updateMany({ data: { smtpHost: null, smtpUser: null, smtpPassword: null } });
  await assert.rejects(() => EmailService.sendReportAttachment('patient@example.invalid', 'report.pdf', Buffer.from('%PDF-test')), /SMTP is not configured/);
  const generic = await EmailService.sendMail({ to: 'synthetic@example.invalid', subject: 'Synthetic test', html: '<p>Test</p>' });
  assert.equal(generic.success, false, 'Missing SMTP must not be reported as a sent email');
  const failed = await prisma.notificationLog.findFirst({ where: { recipient: 'synthetic@example.invalid', subject: 'Synthetic test' }, orderBy: { sentAt: 'desc' } });
  assert.equal(failed?.status, 'FAILED');
  await new Promise<void>(resolve => sink.listen(0, '127.0.0.1', resolve));
  process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_PORT = String((sink.address() as any).port); process.env.SMTP_USER = 'test@example.invalid'; process.env.SMTP_PASS = 'synthetic'; process.env.SMTP_ALLOW_INSECURE_TEST = 'true';
  await EmailService.sendReportAttachment('patient@example.invalid', 'report.pdf', Buffer.from('%PDF-synthetic'));
  assert.match(rawMessage, /Content-Type: application\/pdf/i);
  assert.match(rawMessage, /filename=report\.pdf/i);
  const entry = await prisma.notificationLog.findFirst({ where: { recipient: 'patient@example.invalid', subject: 'Laboratory report' }, orderBy: { sentAt: 'desc' } });
  assert.equal(entry?.status, 'SENT');
  console.log('SMTP configuration failure and loopback report attachment checks passed');
} finally {
  await new Promise<void>(resolve => sink.close(() => resolve()));
  await prisma.$disconnect();
}
