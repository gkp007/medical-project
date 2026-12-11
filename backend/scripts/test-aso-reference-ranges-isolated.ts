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
  await db.investigation.create({ data: { code: 'LS_6228882', name: 'Synthetic ASO', department: 'Synthetic', specimen: 'Serum', container: 'Synthetic', rate: 0, parameters: { create: [{ code: 'ASO', name: 'Antistreptolysin O, ASO Titer', unit: 'Index' }] } } });
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-aso-reference-ranges.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
  const applied = run(); assert.equal(applied.status, 0, applied.stderr); assert.equal(JSON.parse(applied.stdout).applied, 1);
  const record = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228882' }, include: { parameters: { include: { ranges: true } } } });
  const parameter = record.parameters[0]; assert.equal(parameter.unit, 'IU/mL'); assert.equal(parameter.ranges.length, 3);
  const ranges = parameter.ranges.map(range => { const metadata = JSON.parse(range.textualNormal!); return { ...range, ...metadata, textualNormal: metadata.textualNormal }; });
  assert.equal(BiologicalRangeEvaluator.evaluate(150, ranges, 11, 'Female').flag, 'HIGH');
  assert.equal(BiologicalRangeEvaluator.evaluate(150, ranges, 12, 'Female').flag, 'NORMAL');
  assert.equal(BiologicalRangeEvaluator.evaluate(200, ranges, 18, 'Female').flag, 'HIGH');
  assert.equal(JSON.parse(parameter.ranges.find(range => range.minAge === 18)!.textualNormal!).sourceReference, 'Lab-specific; often <200');
  const repeat = run(); assert.equal(repeat.status, 0, repeat.stderr); assert.equal(JSON.parse(repeat.stdout).skipped, 1);
  console.log('ASO workbook precedence, age boundaries, strict limits and repeat migration passed');
} finally { await db.$disconnect(); }
