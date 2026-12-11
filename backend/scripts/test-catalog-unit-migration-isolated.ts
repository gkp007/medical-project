import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { applyCatalogUnitPlan, buildCatalogUnitPlan, inspectCatalogUnitPlan } from '../src/shared/clinical/catalogUnitMigration.js';
import { BiologicalRangeEvaluator } from '../src/shared/clinical/rangeEvaluator.js';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const exportPath = process.argv.find(arg => arg.endsWith('.json'));
if (!exportPath) throw new Error('Provide the catalog export JSON path');
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const catalog = JSON.parse(readFileSync(exportPath, 'utf8'));
const plan = buildCatalogUnitPlan(workbook, catalog);
assert.equal(plan.length, 36);
const modified = structuredClone(catalog);
modified.tests.find((test: any) => test.id === '6228818').parameters[0].rowCells[0] = 'wrong';
assert.throws(() => buildCatalogUnitPlan(workbook, modified), /identity or unit changed/);
const changedAssay = structuredClone(catalog);
changedAssay.tests.find((test: any) => test.id === '6228873').detailTables = [];
assert.throws(() => buildCatalogUnitPlan(workbook, changedAssay), /assay evidence changed/);
const db = new PrismaClient();
try {
  for (const code of new Set(plan.map(item => item.code))) {
    const items = plan.filter(item => item.code === code);
    await db.investigation.create({ data: { code, name: items[0].parameter, department: 'Synthetic', specimen: 'Serum', container: 'Synthetic', rate: 0, parameters: { create: items.map(item => ({ code: `P_${item.fieldId}`, name: item.parameter, unit: item.oldUnit })) } } });
  }
  const firstTest = await db.investigation.findUniqueOrThrow({ where: { code: plan[0].code }, include: { parameters: true } });
  const first = firstTest.parameters[0];
  const patient = await db.patient.create({ data: { uhid: 'UNIT-SYNTHETIC', fullName: 'Synthetic Unit Patient', age: 30, ageYears: 30, gender: 'Female', mobile: '' } });
  const doctor = await db.doctor.create({ data: { id: 'unit-synthetic-doctor', name: 'Synthetic Doctor', specialty: 'General', mobile: '' } });
  async function makeCase(billNumber: string, isAuthorized: boolean) {
    return db.case.create({ data: { billNumber, uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: isAuthorized ? 'Signed Off' : 'Results Entered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: [{ testId: firstTest.id, testCode: firstTest.code, testName: firstTest.name, department: firstTest.department, specimen: firstTest.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] }, clinicalResult: { create: { isAuthorized, parameterValues: JSON.stringify([{ parameterId: first.id, testId: firstTest.id, testName: firstTest.name, code: first.code, name: first.name, value: '25', unit: first.unit, referenceInterval: 'historic' }]) } } } });
  }
  const draft = await makeCase('UNIT-DRAFT', false), signed = await makeCase('UNIT-SIGNED', true);
  const skipTest = await db.investigation.findUniqueOrThrow({ where: { code: plan[7].code }, include: { parameters: true } });
  await db.parameterRange.create({ data: { parameterId: skipTest.parameters[0].id, gender: 'Any', minAge: 18, maxAge: 100, lowerBound: 1, upperBound: 2, textualNormal: 'Existing' } });
  const brokenTest = await db.investigation.findUniqueOrThrow({ where: { code: plan[6].code }, include: { parameters: true } });
  await db.testParameter.update({ where: { id: brokenTest.parameters[0].id }, data: { unit: 'unexpected' } });
  const before = await inspectCatalogUnitPlan(db, plan);
  assert.equal(before.find(p => p.code === plan[6].code)?.status, 'unit-changed');
  assert.equal(before.find(p => p.code === plan[7].code)?.status, 'existing-ranges-preserved');
  await assert.rejects(() => applyCatalogUnitPlan(db, plan), /unit changed/);
  assert.equal((await db.testParameter.findUniqueOrThrow({ where: { id: first.id } })).unit, first.unit, 'Failed migration must roll back earlier unit changes');
  await db.testParameter.update({ where: { id: brokenTest.parameters[0].id }, data: { unit: plan[6].oldUnit } });
  const command = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/migrate-catalog-units.ts', exportPath, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  assert.equal(command.status, 0, `Isolated catalog migration failed: ${(command.stderr || '').slice(-1000)}`);
  const applied = JSON.parse(command.stdout); assert.equal(applied.applied, 35); assert.equal(applied.skipped, 1);
  const ratio = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228809' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(ratio.parameters[0].unit, 'Ratio');
  assert.equal(ratio.parameters[0].ranges[0].lowerBound, 1);
  assert.equal(ratio.parameters[0].ranges[0].upperBound, 2.2);
  const calcium = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228801' }, include: { parameters: { include: { ranges: true } } } });
  const calciumRange = calcium.parameters[0].ranges[0];
  assert.equal(calcium.parameters[0].unit, 'mmol/L');
  assert.equal(calciumRange.minAge, 18);
  assert.equal(calciumRange.lowerBound, 1.12);
  assert.equal(calciumRange.upperBound, 1.32);
  assert.equal(JSON.parse(calciumRange.textualNormal!).sourceSpecimen, 'Heparinized whole blood / plasma per method');
  const bun = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228797' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(bun.parameters[0].unit, 'Ratio');
  assert.equal(bun.parameters[0].ranges[0].lowerBound, 10);
  assert.equal(bun.parameters[0].ranges[0].upperBound, 20);
  const malaria = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228752' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(malaria.parameters.length, 2);
  for (const parameter of malaria.parameters) {
    assert.equal(parameter.unit, '');
    assert.equal(JSON.parse(parameter.ranges[0].textualNormal || '{}').textualNormal, 'Negative');
  }
  const testosterone = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228903' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(testosterone.parameters[0].ranges[0].upperBound, 1000);
  assert.equal(testosterone.parameters[0].ranges[0].gender, 'Male');
  assert.equal(JSON.parse(testosterone.parameters[0].ranges[0].textualNormal || '{}').displayRange, 'Approx. 300–1,000');
  const hcv = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228873' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(hcv.parameters[0].unit, '');
  assert.equal(JSON.parse(hcv.parameters[0].ranges[0].textualNormal || '{}').textualNormal, 'Non-reactive');
  const hiv = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228872' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(hiv.parameters.length, 2);
  for (const parameter of hiv.parameters) {
    assert.equal(parameter.unit, '');
    const range = parameter.ranges[0];
    const meta = JSON.parse(range.textualNormal || '{}');
    assert.equal(meta.textualNormal, 'Non-reactive');
    assert.equal(BiologicalRangeEvaluator.evaluate('Non-reactive', [{ ...range, ...meta }], 30, 'Female').flag, 'NORMAL');
    assert.equal(BiologicalRangeEvaluator.evaluate('Reactive', [{ ...range, ...meta }], 30, 'Female').flag, 'HIGH');
  }
  const ck = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228838' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(ck.parameters[0].unit, 'U/L');
  assert.equal(JSON.parse(ck.parameters[0].ranges[0].textualNormal || '{}').displayRange, 'Approx. 30–200');
  const iron = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228854' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(iron.parameters[0].unit, 'µg/dL');
  assert.ok(iron.parameters[0].ranges.some(r => r.gender === 'Male' && r.lowerBound === 65 && r.upperBound === 175));
  assert.ok(iron.parameters[0].ranges.some(r => r.gender === 'Female' && r.lowerBound === 50 && r.upperBound === 170));
  const egfr = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228859' }, include: { parameters: { include: { ranges: true } } } });
  const egfrRange = egfr.parameters[0].ranges[0];
  const egfrMeta = JSON.parse(egfrRange.textualNormal!);
  const evaluatedRange = { ...egfrRange, ...egfrMeta, textualNormal: egfrMeta.textualNormal };
  assert.equal(BiologicalRangeEvaluator.evaluate(89, [evaluatedRange], 30, 'Female').flag, 'LOW');
  assert.equal(BiologicalRangeEvaluator.evaluate(90, [evaluatedRange], 30, 'Female').flag, 'NORMAL');
  const { PathologyService } = await import('../src/modules/pathology/pathology.service.js');
  const { prisma } = await import('../src/core/database/prisma.client.js');
  try {
    const historical = await PathologyService.getResultsWorksheet(signed.id);
    assert.equal(historical.tests[0].parameters[0].unit, 'mg/dL');
    assert.equal(historical.tests[0].parameters[0].referenceInterval, 'historic');
    const open = await PathologyService.getResultsWorksheet(draft.id);
    const row: any = open.tests[0].parameters[0];
    assert.equal(row.unit, 'U/L'); assert.equal(row.unitConflict.savedUnit, 'mg/dL'); assert.equal(row.flag, 'UNSPECIFIED');
    assert.equal(row.previousValue, null, 'Delta comparison must not compare results in different units');
    await assert.rejects(() => PathologyService.saveResults(draft.id, [{ parameterId: first.id, value: '25', unit: 'U/L' }]), /Review the saved unit/);
    await PathologyService.saveResults(draft.id, [{ parameterId: first.id, value: '25', unit: 'U/L', unitConfirmed: true }]);
    const reviewed: any = (await PathologyService.getResultsWorksheet(draft.id)).tests[0].parameters[0];
    assert.equal(reviewed.unitConflict, null); assert.equal(reviewed.referenceInterval, 'Approx. 9–48');
    const hbsag = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228876' }, include: { parameters: true } });
    const qualitativeCase = await db.case.create({ data: { billNumber: 'UNIT-QUALITATIVE', uhid: patient.uhid, patientId: patient.id, doctorId: doctor.id, modality: 'LAB', reportStatus: 'Registered', grossAmount: 0, netPayable: 0, paidAmount: 0, balanceDue: 0, items: { create: [{ testId: hbsag.id, testCode: hbsag.code, testName: hbsag.name, department: hbsag.department, specimen: hbsag.specimen, rate: 0, netAmount: 0, deliveryTime: new Date() }] } } });
    const qualitative = await PathologyService.getResultsWorksheet(qualitativeCase.id);
    assert.equal(qualitative.tests[0].parameters[0].referenceInterval, 'Non-reactive');
    await PathologyService.saveResults(qualitativeCase.id, [{ parameterId: hbsag.parameters[0].id, value: 'Reactive', unit: '' }]);
    assert.equal((await PathologyService.getResultsWorksheet(qualitativeCase.id)).tests[0].parameters[0].flag, 'HIGH');
  } finally { await prisma.$disconnect(); }
  assert.equal((await db.testParameter.findUniqueOrThrow({ where: { id: skipTest.parameters[0].id } })).unit, plan[7].oldUnit);
  console.log('Catalog unit migration: rollback, source checks, signed history and draft unit review passed');
} finally { await db.$disconnect(); }
