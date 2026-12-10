import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const path = process.argv.find(a => a.endsWith('.json'));
if (!path) throw new Error('Provide catalog export');
const source = JSON.parse(readFileSync(path, 'utf8'));
const fields: Record<string, string[]> = { '6228931': ['9446731'], '6228981': ['9446831'], '6228813': ['9446542', '9446543'], '6228866': ['9446613'], '6228933': ['9446741', '9446742'] };
const { prisma } = await import('../src/core/database/prisma.client.js');
const run = (file: string, apply = false) => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/import-labsmart-fallback-ranges.ts', file, ...(apply ? ['--apply'] : [])], { env: process.env, encoding: 'utf8' });
const alteredPath = join(tmpdir(), `labsmart-invalid-${Date.now()}.json`);
try {
  for (const [id, ids] of Object.entries(fields)) {
    const sourceTest = source.tests.find((t: any) => t.id === id);
    const selected = sourceTest.parameters.filter((p: any) => ids.includes(p.id));
    assert.equal(selected.length, ids.length);
    await prisma.investigation.create({ data: { code: `LS_${id}`, name: sourceTest.catalogCells[1], department: 'Synthetic', specimen: 'Synthetic', container: 'Synthetic', rate: 0, parameters: { create: selected.map((p: any) => ({ code: p.id, name: p.name.trim(), unit: (p.rowCells.length >= 5 ? p.rowCells[3] : p.rowCells[0]) || '', ...(p.id === '9446731' ? { ranges: { create: { gender: 'Any', minAge: 0, maxAge: 120, lowerBound: 1, upperBound: 2 } } } : {}) })) } } });
  }
  const first = run(path, true);
  assert.equal(first.status, 0, first.stderr);
  const plan = JSON.parse(first.stdout).plan;
  assert.equal(plan.filter((p: any) => p.status === 'ready').length, 6);
  assert.equal(plan.find((p: any) => p.fieldId === '9446731').status, 'existing-range-preserved');
  const second = run(path, true);
  assert.equal(second.status, 0, second.stderr);
  assert.ok(JSON.parse(second.stdout).plan.every((p: any) => p.status === 'existing-range-preserved'));
  const result = await prisma.investigation.findUniqueOrThrow({ where: { code: 'LS_6228933' }, include: { parameters: { include: { ranges: true } } } });
  const gravity = result.parameters.find(p => p.name === 'Specific Gravity')!;
  assert.equal(gravity.ranges[0].lowerBound, 1.005);
  assert.equal(JSON.parse(gravity.ranges[0].textualNormal || '{}').sourceField, '9446741');
  source.tests.find((t: any) => t.id === '6228933').parameters.find((p: any) => p.id === '9446741').normalValue.ranges[0].display = '7 - 8';
  writeFileSync(alteredPath, JSON.stringify(source));
  assert.notEqual(run(alteredPath, true).status, 0, 'Contradictory source display must fail closed');
  console.log('Explicit Labsmart fallback imports preserve existing ranges and reject contradictory source data');
} finally { try { unlinkSync(alteredPath); } catch {} await prisma.$disconnect(); }
