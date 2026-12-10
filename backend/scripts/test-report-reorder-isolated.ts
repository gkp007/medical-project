import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = await import('../src/core/database/prisma.client.js');
const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
const { createReportPdf } = await import('../src/shared/clinical/reportPdf.js');
try {
  const test = await prisma.investigation.create({ data: { code: 'REORDER-SYNTHETIC', name: 'Reorder synthetic', department: 'Lab', specimen: 'Blood', container: 'EDTA', rate: 1, parameters: { create: [
    { code: 'REORDER_A', name: 'Alpha', unit: '%', sortOrder: 1 },
    { code: 'REORDER_B', name: 'Beta', unit: '%', groupBy: 'Differential', sortOrder: 2 },
    { code: 'REORDER_C', name: 'Gamma', unit: '%', groupBy: 'Differential', sortOrder: 3 },
    { code: 'REORDER_D', name: 'Delta', unit: '%', sortOrder: 4 },
  ] } }, include: { parameters: { orderBy: { sortOrder: 'asc' } } } });
  const patient = await prisma.patient.create({ data: { uhid: 'REORDER-SYNTHETIC', fullName: 'Synthetic patient', mobile: '', age: 30, ageYears: 30 } });
  const doctor = await prisma.doctor.create({ data: { id: 'reorder-doctor', name: 'Synthetic doctor', specialty: 'General', mobile: '' } });
  const user = await prisma.user.create({ data: { username: 'reorder-user', fullName: 'Synthetic user', email: 'reorder@example.test', passwordHash: 'unused' } });
  const record = await prisma.case.create({ data: { billNumber: 'REORDER-TEST', uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Registered', grossAmount: 1, netPayable: 1, paidAmount: 0, balanceDue: 1, items: { create: [{ testId: test.id, testCode: test.code, testName: test.name, department: test.department, specimen: test.specimen, rate: 1, netAmount: 1, deliveryTime: new Date() }] } } });
  const ids = test.parameters.map(p => p.id);
  const input = test.parameters.map(p => ({ parameterId: p.id, testId: test.id, value: '1' }));
  await PathologyService.saveResults(record.id, input);
  const before = await prisma.clinicalResult.findUniqueOrThrow({ where: { caseId: record.id } });
  await assert.rejects(() => PathologyService.saveResults(record.id, input, undefined, { parameterOrder: { [test.id]: [ids[1], ids[0], ids[2], ids[3]] } }), /Nested parameters must remain together/);
  await assert.rejects(() => PathologyService.saveResults(record.id, input, undefined, { parameterOrder: { [test.id]: [ids[0], ids[0], ids[2], ids[3]] } }), /exactly once/);
  await assert.rejects(() => PathologyService.saveResults(record.id, input, undefined, { parameterOrder: { 'unbilled-test': ids } }), /Invalid test parameter order/);
  assert.equal((await prisma.clinicalResult.findUniqueOrThrow({ where: { caseId: record.id } })).parameterValues, before.parameterValues);
  const order = [ids[3], ids[2], ids[1], ids[0]];
  await PathologyService.saveResults(record.id, input, undefined, { parameterOrder: { [test.id]: order } });
  assert.deepEqual((await PathologyService.getResultsWorksheet(record.id)).tests[0].parameters.map(p => p.id), order);
  const added = await prisma.testParameter.create({ data: { investigationId: test.id, code: 'REORDER_E', name: 'Epsilon', unit: '%', groupBy: 'Differential', sortOrder: 5 } });
  const expandedOrder = [ids[3], ids[2], ids[1], added.id, ids[0]];
  assert.deepEqual((await PathologyService.getResultsWorksheet(record.id)).tests[0].parameters.map(p => p.id), expandedOrder, 'New nested rows are inserted alongside their section without discarding the saved order');
  await PathologyService.saveResults(record.id, [{ parameterId: ids[0], value: '2' }]);
  assert.deepEqual((await PathologyService.getResultsWorksheet(record.id)).tests[0].parameters.map(p => p.id), expandedOrder, 'Partial saves preserve report order');
  await PathologyService.authorizeReport(record.id, user.username, user.id);
  const report = await PathologyService.getNablReport(record.id);
  assert.deepEqual(report.results.map((p: any) => p.parameterId), expandedOrder);
  const pdfPath = join(tmpdir(), `reorder-${marker.schema}.pdf`);
  try {
    writeFileSync(pdfPath, await createReportPdf(report));
    const text = execFileSync('pdftotext', ['-enc', 'UTF-8', pdfPath, '-'], { encoding: 'utf8' });
    assert.ok(text.indexOf('Delta') < text.indexOf('Gamma') && text.indexOf('Gamma') < text.indexOf('Beta') && text.indexOf('Beta') < text.indexOf('Alpha'));
  } finally { try { unlinkSync(pdfPath); } catch {} }
  await assert.rejects(() => PathologyService.saveResults(record.id, input, undefined, { parameterOrder: { [test.id]: ids } }), /signed off/);
  console.log('Reordering: nested groups, validation, draft reload, partial save, signed report and PDF passed');
} finally { await prisma.$disconnect(); }
