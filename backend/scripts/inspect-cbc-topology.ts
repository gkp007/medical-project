import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
try {
  const investigations = await db.investigation.findMany({ where: { OR: [{ code: { contains: 'CBC' } }, { name: { contains: 'CBC' } }, { code: { in: ['LS_6228740', 'LS_6228768'] } }] }, select: { id: true, code: true, name: true, parameters: { select: { id: true, code: true, name: true, unit: true, formula: true, isCalculated: true, ranges: { select: { lowerBound: true, upperBound: true, textualNormal: true } } } } } });
  const panels = await db.testPanel.findMany({ where: { name: { contains: 'CBC' } }, select: { id: true, name: true, testIds: true } });
  console.log(JSON.stringify({ investigations, panels }, null, 2));
} finally { await db.$disconnect(); }
