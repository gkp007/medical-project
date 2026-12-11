import 'dotenv/config';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
const schema = process.env.ISOLATED_E2E_SCHEMA || '';
if (!/^codex_e2e_[a-f0-9]{24}$/.test(schema)) throw new Error('Expected an isolated schema with a migrated CBC');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', schema); process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const source = process.argv.find(arg => arg.endsWith('.json')); if (!source) throw new Error('Provide Labsmart export');
const db = new PrismaClient();
try {
  const run = () => spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/prepare-inactive-cbc-absolute.ts', source, '--apply'], { env: process.env, encoding: 'utf8', timeout: 180000 });
  const created = run(); assert.equal(created.status, 0, created.stderr); assert.equal(JSON.parse(created.stdout).status, 'draft-created');
  const target = await db.investigation.findUniqueOrThrow({ where: { code: 'CBC_ABSOLUTE_LABSMART_6228740' }, include: { parameters: true } });
  assert.equal(target.isActiveInRatelist, false); assert.equal(target.rate, 0); assert.equal(target.parameters.length, 22);
  assert.equal(target.parameters.filter(p => p.groupBy === 'Differential Leukocyte Count (Absolute count)').length, 5);
  const { CaseService } = await import('../src/modules/cases/case.service.js');
  await assert.rejects(() => CaseService.createCase({ investigations: [{ testId: target.id, itemType: 'test' }] }), /not available in the current test database/);
  const repeat = run(); assert.equal(repeat.status, 0, repeat.stderr); assert.equal(JSON.parse(repeat.stdout).status, 'already-configured');
  console.log('Absolute CBC draft: nested master created, direct billing blocked while inactive, repeat safe');
} finally { await db.$disconnect(); }
