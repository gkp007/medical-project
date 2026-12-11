import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import bcrypt from 'bcryptjs';
const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(marker.schema)) throw new Error('Invalid isolated schema');
const url = new URL(process.env.DATABASE_URL || ''); url.searchParams.set('schema', marker.schema); process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const source = process.argv.find(arg => arg.endsWith('.json')); if (!source) throw new Error('Provide catalog export');
const { prisma } = await import('../src/core/database/prisma.client.js');
try {
  await prisma.user.upsert({ where: { username: 'isolated-admin' }, update: {}, create: { username: 'isolated-admin', fullName: 'Synthetic Admin', email: 'isolated@example.invalid', passwordHash: await bcrypt.hash('Only-for-isolated-test-312!', 10), role: 'SUPER_ADMIN', isOwner: true, canBilling: true, canResultsEntry: true, canAuthorize: true, canAuditMaster: true } });
  await prisma.doctor.upsert({ where: { id: 'doc-self' }, update: {}, create: { id: 'doc-self', name: 'Self referral', specialty: 'General', mobile: '' } });
  await prisma.investigation.upsert({ where: { code: 'HBA1C' }, update: {}, create: { code: 'HBA1C', name: 'HbA1c (Glycosylated Hemoglobin)', department: 'Biochemistry', specimen: 'Blood', container: 'EDTA', rate: 450 } });
  const test = await prisma.investigation.findUniqueOrThrow({ where: { code: 'HBA1C' }, include: { _count: { select: { parameters: true } } } });
  if (!test._count.parameters) {
    const run = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/prepare-hba1c-master.ts', source, '--target-code=HBA1C', '--apply'], { env: process.env, encoding: 'utf8', timeout: 120000 });
    if (run.status !== 0) throw new Error(run.stderr);
  }
  await prisma.investigation.update({ where: { code: 'LS_6228839' }, data: { rate: 200 } });
  console.log(JSON.stringify({ schema: marker.schema, tests: ['HBA1C', 'LS_6228839'] }));
} finally { await prisma.$disconnect(); }
