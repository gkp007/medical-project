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
const db = new PrismaClient();
try {
  await db.investigation.create({ data: { code: 'LS_6228740', name: 'Synthetic absolute differential', department: 'Synthetic', specimen: 'Blood', container: 'EDTA', rate: 0, parameters: { create: [{ code: 'MONO', name: 'Absolute Monocyte Count', unit: '/cumm' }, { code: 'BASO', name: 'Absolute Basophil Count', unit: '/cumm' }] } } });
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-absolute-differential-ranges.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const first = run(); assert.equal(first.status, 0, first.stderr); assert.equal(JSON.parse(first.stdout).applied, 2);
  const test = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228740' }, include: { parameters: { include: { ranges: true } } } });
  const mono = test.parameters.find(p => p.code === 'MONO')!.ranges[0], baso = test.parameters.find(p => p.code === 'BASO')!.ranges[0];
  assert.equal(JSON.parse(mono.textualNormal!).displayRange, 'Approx. 200 - 800');
  assert.equal(baso.lowerBound, 20); assert.equal(baso.upperBound, 100);
  assert.equal(BiologicalRangeEvaluator.evaluate(200, [{ ...mono, ...JSON.parse(mono.textualNormal!) }], 17, 'Male').flag, 'UNSPECIFIED');
  const again = run(); assert.equal(again.status, 0, again.stderr); assert.equal(JSON.parse(again.stdout).skipped, 2);
  console.log('Absolute differential: workbook conversion, Labsmart fallback, age and repeat checks passed');
} finally { await db.$disconnect(); }
