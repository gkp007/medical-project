import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

// Read-only inventory for explicit workbook-to-catalog candidates.
const codes = ['LS_6228808', 'LS_6228761', 'LS_6228854', 'LS_6228903', 'LS_6228969', 'LS_6228872', 'LS_6228873', 'LS_6228871', 'LS_6228838'];
const db = new PrismaClient();
try {
  const tests = await db.investigation.findMany({ where: { code: { in: codes } }, select: { code: true, name: true, parameters: { select: { id: true, name: true, unit: true, ranges: { select: { lowerBound: true, upperBound: true, textualNormal: true } } } } } });
  console.log(JSON.stringify({ tests }, null, 2));
} finally { await db.$disconnect(); }
