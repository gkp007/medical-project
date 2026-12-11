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
  await db.investigation.create({ data: { code: 'LS_6228867', name: 'Synthetic pregnancy GTT', department: 'Synthetic', specimen: 'Blood', container: 'Synthetic', rate: 0, parameters: { create: ['Fasting', '1 hour', '2 hour', '3 hour'].map((name, index) => ({ code: `P${index}`, name, unit: 'mg/dL' })) } } });
  await db.investigation.create({ data: { code: 'LS_6228968', name: 'Synthetic pregnancy glucose challenge', department: 'Synthetic', specimen: 'Blood', container: 'Synthetic', rate: 0, parameters: { create: [{ code: 'GCT', name: 'Glucose Challenge Test (GCT); Pregnancy , 75g Glucose', unit: 'mg/dL' }] } } });
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-pregnancy-glucose-ranges.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const first = run(); assert.equal(first.status, 0, first.stderr); assert.equal(JSON.parse(first.stdout).applied, 5);
  const test = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228867' }, include: { parameters: { include: { ranges: true } } } });
  const stored = test.parameters.find(p => p.name === 'Fasting')!.ranges[0], metadata = JSON.parse(stored.textualNormal!);
  const ranges = [{ ...stored, ...metadata, textualNormal: metadata.textualNormal }];
  assert.equal(BiologicalRangeEvaluator.evaluate(80, ranges, 30, 'Female').flag, 'UNSPECIFIED');
  assert.equal(BiologicalRangeEvaluator.evaluate(80, ranges, 30, 'Female', 'Years', 'pregnant').flag, 'NORMAL');
  const again = run(); assert.equal(again.status, 0, again.stderr); assert.equal(JSON.parse(again.stdout).skipped, 5);
  console.log('Pregnancy glucose: source identity, context and repeat checks passed');
} finally { await db.$disconnect(); }
