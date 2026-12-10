import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { buildCatalogUnitPlan, inspectCatalogUnitPlan, applyCatalogUnitPlan } from '../src/shared/clinical/catalogUnitMigration.js';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

const exportPath = process.argv.find(arg => arg.endsWith('.json'));
if (!exportPath) throw new Error('Provide the Labsmart catalog export JSON path');
const workbook = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const catalog = JSON.parse(readFileSync(exportPath, 'utf8'));
const plan = buildCatalogUnitPlan(workbook, catalog);
const apply = process.argv.includes('--apply');
const connection = process.env.DATABASE_URL || '';
const schema = new URL(connection).searchParams.get('schema') || 'public';
const isolated = process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema);
if (apply && !isolated) await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const db = new PrismaClient();
try {
  if (apply) {
    const result = await applyCatalogUnitPlan(db, plan);
    console.log(JSON.stringify({ mode: isolated ? 'applied-isolated' : 'applied', ...result }));
  } else {
    const reconciliation = await inspectCatalogUnitPlan(db, plan);
    console.log(JSON.stringify({ mode: 'preview', reconciliation, plan, sourceConflicts: [{ code: 'LS_6228811', note: 'Workbook U/L takes precedence; Labsmart exports U/I. Labsmart values are not converted or imported.' }, { code: 'LS_6228950', note: 'Workbook ng/dL takes precedence; Labsmart exports pg/mL. Labsmart values are not converted or imported.' }] }, null, 2));
  }
} finally { await db.$disconnect(); }
