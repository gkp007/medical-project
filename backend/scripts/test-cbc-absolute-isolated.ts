import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const exportPath = process.argv.find(x => x.endsWith('.json'));
if (!exportPath) throw new Error('Provide Labsmart catalog export');
const { prisma } = await import('../src/core/database/prisma.client.js');
const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
try {
  const suffix = Date.now().toString(), code = `CBC_ABSOLUTE_${suffix}`;
  const test = await prisma.investigation.create({ data: { code, name: 'Synthetic CBC with absolute counts', department: 'Haematology', specimen: 'Whole blood', container: 'EDTA', rate: 250 } });
  const migration = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/prepare-cbc-absolute-master.ts', exportPath, `--target-code=${code}`, '--apply'], { env: process.env, encoding: 'utf8' });
  assert.equal(migration.status, 0, migration.stderr);
  const master = await prisma.investigation.findUniqueOrThrow({ where: { id: test.id }, include: { parameters: { include: { ranges: true }, orderBy: { sortOrder: 'asc' } } } });
  assert.equal(master.parameters.length, 22);
  const absolute = master.parameters.filter(p => p.groupBy === 'Differential Leukocyte Count (Absolute count)');
  assert.equal(absolute.length, 5);
  assert.ok(absolute.every(p => p.unit === 'x10^3/μL' && p.isCalculated));
  assert.ok(absolute[0].ranges.some(r => r.minAge === 18 && r.lowerBound === 1.5 && r.upperBound === 7.5));
  assert.ok(absolute[3].ranges.some(r => r.minAge === 18 && r.lowerBound === 0.2 && r.upperBound === 0.8));
  const patient = await prisma.patient.create({ data: { uhid: code, fullName: 'Synthetic CBC Patient', age: 30, ageYears: 30, gender: 'Male', mobile: '' } });
  const standard = await prisma.investigation.findUniqueOrThrow({ where: { code: 'CBC' } });
  const bill = await prisma.case.create({ data: { billNumber: code, uhid: patient.uhid, patientId: patient.id, doctorId: 'doc-self', modality: 'LAB', reportStatus: 'Registered', grossAmount: 250, netPayable: 250, paidAmount: 250, balanceDue: 0, items: { create: [{ testId: test.id, testCode: code, testName: test.name, department: test.department, specimen: test.specimen, rate: 250, netAmount: 250, deliveryTime: new Date() }, { testId: standard.id, testCode: standard.code, testName: standard.name, department: standard.department, specimen: standard.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] } } });
  const input: Record<string, string> = { CBCABS_6228738: '6000', CBCABS_6228739_9446441: '50', CBCABS_6228739_9446442: '25', CBCABS_6228739_9446443: '5', CBCABS_6228739_9446444: '5', CBCABS_6228739_9446445: '1' };
  const save = async () => {
    await PathologyService.saveResults(bill.id, master.parameters.map(p => ({ parameterId: p.id, code: p.code, unit: p.unit, value: input[p.code] || '' })));
    return (await PathologyService.getResultsWorksheet(bill.id)).tests.find(t => t.testId === test.id)!.parameters as any[];
  };
  let rows = await save();
  assert.equal(Number(rows.find(p => p.code === 'CBCABS_6228740_9446446').value), 3);
  assert.equal(Number(rows.find(p => p.code === 'CBCABS_6228740_9446447').value), 1.5);
  assert.equal(Number(rows.find(p => p.code === 'CBCABS_6228768').value), 2);
  input.CBCABS_6228739_9446441 = '';
  rows = await save();
  assert.equal(rows.find(p => p.code === 'CBCABS_6228740_9446446').value, '');
  assert.equal(rows.find(p => p.code === 'CBCABS_6228768').value, '');
  console.log('Absolute CBC hierarchy, workbook precedence and calculated result persistence passed');
} finally { await prisma.$disconnect(); }
