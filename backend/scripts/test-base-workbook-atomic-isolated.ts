import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema);
process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { PrismaClient } = await import('@prisma/client');
const { applyBaseWorkbookPlan } = await import('../src/shared/clinical/baseWorkbookImport.js');
const db = new PrismaClient();
try {
  const suffix = Date.now().toString();
  const tests = [];
  for (const name of ['First', 'Second']) tests.push(await db.investigation.create({ data: { code: `ATOMIC_${name}_${suffix}`, name, department: 'Synthetic', specimen: 'Synthetic', container: 'Synthetic', rate: 0, parameters: { create: { code: name, name, unit: 'mg/dL' } } }, include: { parameters: true } }));
  const plan = tests.map(test => ({ parameterId: test.parameters[0].id, testCode: test.code, parameter: test.parameters[0].name, unit: 'mg/dL', intervals: [{ gender: 'Any', minAge: 18, maxAge: 120, lowerBound: 1, upperBound: 5, textualNormal: 'Synthetic source' }] }));
  await db.testParameter.update({ where: { id: plan[1].parameterId }, data: { unit: 'wrong' } });
  await assert.rejects(() => applyBaseWorkbookPlan(db, plan), /identity or unit changed/);
  assert.equal(await db.parameterRange.count({ where: { parameterId: { in: plan.map(p => p.parameterId) } } }), 0, 'The first parameter must roll back');
  await db.testParameter.update({ where: { id: plan[1].parameterId }, data: { unit: 'mg/dL' } });
  await db.parameterRange.create({ data: { parameterId: plan[1].parameterId, gender: 'Any', minAge: 18, maxAge: 120, lowerBound: 2, upperBound: 4, textualNormal: 'Existing' } });
  assert.deepEqual(await applyBaseWorkbookPlan(db, plan), { applied: 1, skipped: 1 });
  assert.equal((await db.parameterRange.findFirstOrThrow({ where: { parameterId: plan[1].parameterId } })).textualNormal, 'Existing');
  assert.deepEqual(await applyBaseWorkbookPlan(db, plan), { applied: 0, skipped: 2 });
  console.log('Base workbook import rolls back on changed identities and preserves existing ranges');
} finally { await db.$disconnect(); }
