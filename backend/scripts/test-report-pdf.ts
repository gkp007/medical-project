import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createReportPdf } from '../src/shared/clinical/reportPdf.js';

const folder = mkdtempSync(join(tmpdir(), 'lab-report-test-'));
try {
  const pdf = await createReportPdf({ clinic: { clinicName: 'Test laboratory' }, case: { billNumber: 'TEST-1' }, patient: { fullName: 'Synthetic Patient', age: '30 Years', gender: 'Female' }, referringDoctor: 'Self', isAuthorized: true, authorizedBy: 'test-clinician', interpretation: '<p>Clinical note</p><table><tr><th>Marker</th><th>High</th><th>Low</th></tr><tr><td>MCV</td><td>First meaning</td><td>Second meaning</td></tr></table>', printSettings: { tests: { hidden: { printReady: false } }, groupNotes: { cbc: { notes: 'Synthetic note' } } }, results: [{ testId: 'cbc', testName: 'CBC', groupBy: 'Differential', name: 'Neutrophils', value: '0', unit: 'x10^3/μL', referenceInterval: '2 - 7', flag: 'LOW' }, { testId: 'hidden', testName: 'Hidden test', name: 'Hidden result', value: '12' }] });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const path = join(folder, 'report.pdf'); writeFileSync(path, pdf);
  const rendered = execFileSync('pdftotext', ['-enc', 'UTF-8', path, '-'], { encoding: 'utf8' });
  for (const value of ['Synthetic Patient', 'Differential', 'Neutrophils', 'Result: 0', 'x10^3/μL', '2 - 7', 'LOW', 'test-clinician', 'Synthetic note', 'MCV', 'First meaning', 'Second meaning']) assert.ok(rendered.includes(value), `PDF is missing ${value}`);
  const positioned = execFileSync('pdftotext', ['-bbox', path, '-'], { encoding: 'utf8' });
  const xOf = (word: string) => Number(positioned.match(new RegExp(`<word xMin="([0-9.]+)"[^>]*>${word}</word>`))?.[1]);
  assert.ok(xOf('Neutrophils') > xOf('Differential'), 'A grouped parameter must be indented below its heading');
  assert.ok(!rendered.includes('Hidden result'), 'A test that is not print-ready must not appear');
  const longReport = await createReportPdf({ patient: { fullName: 'Synthetic' }, results: Array.from({ length: 80 }, (_, i) => ({ testId: 'cbc', testName: 'CBC', groupBy: 'Differential', name: `Cell ${i + 1}`, value: '1', unit: '%' })) });
  const longPath = join(folder, 'long.pdf'); writeFileSync(longPath, longReport);
  const pages = execFileSync('pdftotext', ['-enc', 'UTF-8', longPath, '-'], { encoding: 'utf8' }).split('\f').filter(page => page.trim());
  assert.ok(pages.length > 1);
  assert.ok(pages.every(page => page.includes('Differential')), 'A continued group must retain its heading on each page');
  console.log('PDF content and Unicode checks passed');
} finally { rmSync(folder, { recursive: true, force: true }); }
