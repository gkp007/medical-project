import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// A disabled draft preserves the panel structure without inventing a billable
// price. The laboratory must enter its rate and enable it in its ratelist.
const code = 'CBC_ABSOLUTE_LABSMART_6228740';
const source = process.argv.find(arg => arg.endsWith('.json'));
if (!source) throw new Error('Provide the Labsmart catalog export');
const apply = process.argv.includes('--apply'), connection = process.env.DATABASE_URL || '';
const schema = new URL(connection).searchParams.get('schema') || 'public';
if (apply && !(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  let target = await db.investigation.findUnique({ where: { code }, include: { parameters: true } });
  if (target && (target.name !== 'CBC (with absolute counts)' || target.isDeleted)) throw new Error('Reserved CBC draft identity is already in use');
  if (!target) {
    const candidates = await db.investigation.findMany({ where: { isDeleted: false, name: { contains: 'absolute', mode: 'insensitive' } }, select: { name: true } });
    if (candidates.some(candidate => /\bcbc\b|complete blood|hemogram/i.test(candidate.name))) throw new Error('An absolute-count CBC already exists; reconcile it before creating a draft');
  }
  if (!target && apply) {
    const standard = await db.investigation.findUnique({ where: { code: 'CBC' }, include: { _count: { select: { parameters: true } } } });
    if (!standard || standard._count.parameters !== 20) throw new Error('Standard CBC must be migrated first');
    target = await db.investigation.create({ data: { code, name: 'CBC (with absolute counts)', department: standard.department, categoryId: standard.categoryId, specimen: standard.specimen, container: standard.container, rate: 0, isActiveInRatelist: false, testType: 'Single parameter' }, include: { parameters: true } });
  }
  if (!target) { console.log(JSON.stringify({ mode: 'preview', status: 'ready-to-create', code, requiresLabPrice: true })); }
  else if (target.parameters.length === 0 && apply) {
    if (target.isActiveInRatelist || target.rate !== 0) throw new Error('Unconfigured CBC draft changed; refusing to populate');
    const run = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/prepare-cbc-absolute-master.ts', source, `--target-code=${code}`, '--apply'], { env: process.env, encoding: 'utf8', timeout: 180000 });
    if (run.status !== 0) throw new Error(`CBC absolute master migration failed: ${(run.stderr || '').slice(-1000)}`);
    const output = JSON.parse(run.stdout);
    if (output.parameterCount !== 22) throw new Error('Unexpected CBC absolute parameter count');
    console.log(JSON.stringify({ mode: 'applied', status: 'draft-created', code, parameterCount: output.parameterCount, requiresLabPrice: true }));
  } else if (target.parameters.length === 22 && target.parameters.every(parameter => parameter.code.startsWith('CBCABS_'))) {
    console.log(JSON.stringify({ mode: apply ? 'applied' : 'preview', status: 'already-configured', code, parameterCount: target.parameters.length, requiresLabPrice: !target.isActiveInRatelist }));
  } else if (target.parameters.length) throw new Error('CBC draft parameters do not match the expected migrated structure');
  else console.log(JSON.stringify({ mode: 'preview', status: 'ready-to-populate', code, requiresLabPrice: true }));
} finally { await db.$disconnect(); }
