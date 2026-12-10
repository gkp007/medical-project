import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { buildWorkbookRangePlan, applyWorkbookRangePlan, inspectWorkbookRangePlan } from '../src/shared/clinical/workbookRangeImport.js';
import { BiologicalRangeEvaluator } from '../src/shared/clinical/rangeEvaluator.js';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const read = (name: string) => JSON.parse(readFileSync(`../docs/${name}`, 'utf8'));
const workbook = read('reference-workbook-extract.json'), intervals = read('workbook-additional-ranges-staged.json'), limits = read('workbook-decision-limits-staged.json');
const plan = buildWorkbookRangePlan(workbook, intervals, limits);
assert.equal(plan.length, 16); assert.equal(plan.reduce((n, p) => n + p.ranges.length, 0), 19);
const indirect = plan.find(p => p.code === 'LS_6228778')!;
assert.equal(indirect.ranges[0].upperBound, 0.9);
assert.equal(JSON.parse(indirect.ranges[0].textualNormal).sourceReference, 'Calculated; commonly 0.2–0.9');
assert.equal(JSON.parse(indirect.ranges[0].textualNormal).displayRange, 'Calculated; commonly 0.2–0.9');
const pt = plan.find(p => p.code === 'LS_6228761')!;
assert.equal(JSON.parse(pt.ranges[0].textualNormal).displayRange, 'Approx. 11–13.5');
const tampered = structuredClone(limits); tampered.plan[0].upperBound = 201;
assert.throws(() => buildWorkbookRangePlan(workbook, intervals, tampered), /differs from workbook/);
const badSex = structuredClone(intervals); badSex.plan.find((x: any) => x.code === 'LS_6228954').ranges[0].gender = 'Female';
assert.throws(() => buildWorkbookRangePlan(workbook, badSex, limits), /sex differs from workbook/);
const db = new PrismaClient();
try {
  for (const item of plan) {
    await db.investigation.create({ data: { code: item.code, name: item.parameter, department: 'Synthetic', specimen: 'Synthetic', container: 'Synthetic', rate: 0, parameters: { create: { id: item.parameterId, code: `P_${item.code}`, name: item.parameter, unit: item.unit } } } });
  }
  const first = plan[0], last = plan[plan.length - 1];
  await db.parameterRange.create({ data: { parameterId: first.parameterId, gender: 'Any', minAge: 18, maxAge: 100, lowerBound: 4, upperBound: 5, textualNormal: 'Pre-existing' } });
  await db.testParameter.update({ where: { id: last.parameterId }, data: { unit: 'wrong unit' } });
  const preflight = await inspectWorkbookRangePlan(db, plan);
  assert.equal(preflight.find(x => x.parameterId === first.parameterId)?.status, 'existing-range-preserved');
  assert.equal(preflight.find(x => x.parameterId === last.parameterId)?.status, 'identity-or-unit-mismatch');
  await assert.rejects(() => applyWorkbookRangePlan(db, plan), /identity or unit changed/);
  assert.equal(await db.parameterRange.count(), 1, 'A mismatched identity must roll back the whole transaction');
  await db.testParameter.update({ where: { id: last.parameterId }, data: { unit: last.unit } });
  const command = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-staged-workbook-ranges.ts', '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  assert.equal(command.status, 0, `Isolated import command failed: ${(command.stderr || '').slice(-1000)}`);
  const applied = JSON.parse(command.stdout);
  assert.equal(applied.mode, 'applied-isolated'); assert.equal(applied.applied, 15); assert.equal(applied.skipped, 1);
  assert.equal((await db.parameterRange.findFirstOrThrow({ where: { parameterId: first.parameterId } })).textualNormal, 'Pre-existing');
  const repeated = await applyWorkbookRangePlan(db, plan);
  assert.equal(repeated.applied.length, 0); assert.equal(repeated.skipped.length, 16);
  const cholesterol = plan.find(p => p.code === 'LS_6228786')!;
  const stored = await db.parameterRange.findFirstOrThrow({ where: { parameterId: cholesterol.parameterId } });
  const meta = JSON.parse(stored.textualNormal!);
  const range = { ...stored, ...meta, textualNormal: meta.textualNormal };
  assert.equal(meta.sourceWorkbook, 'Aastha_Blood_Test_Reference_Ranges.xlsx');
  assert.equal(BiologicalRangeEvaluator.evaluate(199, [range], 30, 'Female').flag, 'NORMAL');
  assert.equal(BiologicalRangeEvaluator.evaluate(200, [range], 30, 'Female').flag, 'HIGH');
  assert.equal(BiologicalRangeEvaluator.evaluate(199, [range], 17, 'Female').flag, 'UNSPECIFIED');
  const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
  const { prisma } = await import('../src/core/database/prisma.client.js');
  const test = await db.investigation.findUniqueOrThrow({ where: { code: cholesterol.code } });
  const patient = await db.patient.create({ data: { uhid: 'RANGE-SYNTHETIC', fullName: 'Synthetic Range Patient', age: 30, ageYears: 30, gender: 'Female', mobile: '' } });
  const doctor = await db.doctor.create({ data: { id: 'range-synthetic-doctor', name: 'Synthetic Doctor', specialty: 'General', mobile: '' } });
  const testCase = await db.case.create({ data: { billNumber: 'RANGE-SYNTHETIC', uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Registered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: [{ testId: test.id, testCode: test.code, testName: test.name, department: test.department, specimen: test.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] } } });
  try {
    const worksheet = await PathologyService.getResultsWorksheet(testCase.id);
    assert.equal(worksheet.tests[0].parameters[0].referenceInterval, '<200');
    await PathologyService.saveResults(testCase.id, [{ parameterId: cholesterol.parameterId, testId: test.id, testName: test.name, value: '200' }]);
    const reloaded = await PathologyService.getResultsWorksheet(testCase.id);
    assert.equal(reloaded.tests[0].parameters[0].flag, 'HIGH');
    assert.equal(reloaded.tests[0].parameters[0].referenceInterval, '<200');
  } finally { await prisma.$disconnect(); }
  console.log('Workbook import: source checks, rollback, preservation, repeatability and decision-limit boundaries passed');
} finally { await db.$disconnect(); }
