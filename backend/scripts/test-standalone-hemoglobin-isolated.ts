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
  await db.investigation.create({ data: { code: 'LS_6228839', name: 'Synthetic hemogram', department: 'Synthetic', specimen: 'Blood', container: 'EDTA', rate: 0, parameters: { create: [{ code: 'HB', name: 'Hemoglobin', unit: 'g/dl' }] } } });
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-cbc-standalone-hemoglobin.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const first = run(); assert.equal(first.status, 0, first.stderr); assert.equal(JSON.parse(first.stdout).applied, 1);
  const test = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228839' }, include: { parameters: { include: { ranges: true } } } });
  const ranges = test.parameters[0].ranges.map(range => { const metadata = JSON.parse(range.textualNormal!); return { ...range, ...metadata, textualNormal: metadata.textualNormal }; });
  assert.equal(ranges.length, 5);
  assert.equal(BiologicalRangeEvaluator.evaluate(18, ranges, 10, 'Male', 'Days').referenceIntervalText, '17 - 21');
  assert.equal(BiologicalRangeEvaluator.evaluate(14, ranges, 10, 'Male', 'Years').referenceIntervalText, '13 - 17');
  assert.equal(BiologicalRangeEvaluator.evaluate(14, ranges, 30, 'Male', 'Years').referenceIntervalText, '13.5–17.5');
  assert.equal(BiologicalRangeEvaluator.evaluate(14, ranges, 30, 'Female', 'Years').flag, 'UNSPECIFIED');
  assert.equal(BiologicalRangeEvaluator.evaluate(14, ranges, 30, 'Female', 'Years', 'non_pregnant').referenceIntervalText, '12.0–15.5');
  const again = run(); assert.equal(again.status, 0, again.stderr); assert.equal(JSON.parse(again.stdout).skipped, 1);
  console.log('Standalone hemoglobin: source precedence, neonatal and adult context checks passed');
} finally { await db.$disconnect(); }
