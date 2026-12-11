import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { BiologicalRangeEvaluator } from '../src/shared/clinical/rangeEvaluator.js';
const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema); process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const source = process.argv.find(arg => arg.endsWith('.json')); if (!source) throw new Error('Provide Labsmart export');
const preview = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-labsmart-units-preview.json'), 'utf8'));
if (preview.targets.length !== 30) throw new Error('Expected verified source preview');
const db = new PrismaClient();
try {
  for (const code of new Set<string>(preview.targets.map((target: any) => target.code))) {
    const targets = preview.targets.filter((target: any) => target.code === code);
    await db.investigation.create({ data: { code, name: targets[0].name, department: 'Synthetic', specimen: 'Blood', container: 'Synthetic', rate: 0, parameters: { create: targets.map((target: any) => ({ code: `P_${target.fieldId}`, name: target.name, unit: target.oldUnit })) } } });
  }
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-labsmart-unit-ranges.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const broken = preview.targets[preview.targets.length - 1];
  await db.testParameter.update({ where: { id: (await db.investigation.findUniqueOrThrow({ where: { code: broken.code }, include: { parameters: true } })).parameters[0].id }, data: { unit: 'wrong' } });
  assert.notEqual(run().status, 0, 'A changed unit must reject the entire batch');
  const first = await db.investigation.findUniqueOrThrow({ where: { code: preview.targets[0].code }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(first.parameters[0].ranges.length, 0, 'Failed migration must roll back');
  await db.testParameter.update({ where: { id: (await db.investigation.findUniqueOrThrow({ where: { code: broken.code }, include: { parameters: true } })).parameters[0].id }, data: { unit: broken.oldUnit } });
  const applied = run(); assert.equal(applied.status, 0, applied.stderr); assert.equal(JSON.parse(applied.stdout).applied, 30);
  const result = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228830' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(result.parameters[0].unit, 'IU/mL');
  const stored = result.parameters[0].ranges[0], metadata = JSON.parse(stored.textualNormal!);
  const ranges = [{ ...stored, ...metadata, textualNormal: metadata.textualNormal }];
  assert.equal(BiologicalRangeEvaluator.evaluate(29, ranges, 30, 'Male').flag, 'NORMAL');
  assert.equal(BiologicalRangeEvaluator.evaluate(30, ranges, 30, 'Male').flag, 'HIGH');
  const differential = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228899' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(differential.parameters.length, 6);
  assert.ok(differential.parameters.every(parameter => parameter.ranges.length === 1));
  const ratio = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228791' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(ratio.parameters[0].unit, 'Ratio');
  assert.equal(ratio.parameters[0].ranges[0].lowerBound, 1.5);
  assert.equal(ratio.parameters[0].ranges[0].upperBound, 3.5);
  const repeated = run(); assert.equal(repeated.status, 0, repeated.stderr); assert.equal(JSON.parse(repeated.stdout).skipped, 30);
  console.log('Labsmart unit ranges: strict threshold, rollback and repeat checks passed');
} finally { await db.$disconnect(); }
