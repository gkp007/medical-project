import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { buildWorkbookRangePlan, applyWorkbookRangePlan, inspectWorkbookRangePlan } from '../src/shared/clinical/workbookRangeImport.js';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

const read = (name: string) => JSON.parse(readFileSync(`../docs/${name}`, 'utf8'));
const plan = buildWorkbookRangePlan(read('reference-workbook-extract.json'), read('workbook-additional-ranges-staged.json'), read('workbook-decision-limits-staged.json'));
const apply = process.argv.includes('--apply');
const dbUrl = new URL(process.env.DATABASE_URL || '');
const schema = dbUrl.searchParams.get('schema') || 'public';
const isolated = process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema);
if (apply && !isolated) await verifyReferenceDeployment(process.env.DATABASE_URL || '', process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  if (apply) {
    const result = await applyWorkbookRangePlan(db, plan);
    console.log(JSON.stringify({ mode: isolated ? 'applied-isolated' : 'applied', parameters: plan.length, applied: result.applied.length, skipped: result.skipped.length }));
  } else {
    const reconciliation = await inspectWorkbookRangePlan(db, plan);
    console.log(JSON.stringify({ mode: 'preview', parameters: plan.length, ranges: plan.reduce((n, item) => n + item.ranges.length, 0), reconciliation, plan }, null, 2));
  }
} finally { await db.$disconnect(); }
