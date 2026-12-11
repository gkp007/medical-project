import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PrismaClient } from '@prisma/client';
import { databaseTargetFingerprint } from '../src/shared/clinical/referenceCapabilities.js';

// Contains catalog masters and their ranges, not patient or report records.
const db = new PrismaClient();
try {
  const investigations = await db.investigation.findMany({ select: { id: true, code: true, name: true, testType: true, parameters: { include: { ranges: true } } } });
  const path = join(tmpdir(), `medicalproject-catalog-backup-${Date.now()}.json`);
  writeFileSync(path, JSON.stringify({ databaseTarget: databaseTargetFingerprint(process.env.DATABASE_URL || ''), capturedAt: new Date().toISOString(), investigations }), { flag: 'wx' });
  console.log(JSON.stringify({ path, investigations: investigations.length, parameters: investigations.reduce((n, test) => n + test.parameters.length, 0) }));
} finally { await db.$disconnect(); }
