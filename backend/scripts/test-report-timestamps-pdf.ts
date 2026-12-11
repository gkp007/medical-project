import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReportPdf } from '../src/shared/clinical/reportPdf.js';

const path = join(tmpdir(), `synthetic-report-${randomUUID()}.pdf`);
try {
  const pdf = await createReportPdf({ case: { collectedAt: '2026-01-02T03:00:00.000Z', receivedAt: '2026-01-02T04:00:00.000Z', reportedAt: '2026-01-02T05:00:00.000Z' }, patient: {}, results: [] });
  writeFileSync(path, pdf);
  const text = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' });
  assert.match(text, /Collected:\s*2026-01-02 03:00 UTC/);
  assert.match(text, /Received:\s*2026-01-02 04:00 UTC/);
  assert.match(text, /Reported:\s*2026-01-02 05:00 UTC/);
  console.log('Report PDF contains the saved timestamps with an explicit UTC timezone');
} finally { try { unlinkSync(path); } catch {} }
