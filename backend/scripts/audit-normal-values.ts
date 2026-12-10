import { PrismaClient } from '@prisma/client';
import { ALL_LABSMART_TESTS } from '../../frontend/src/pages/manage/allLabsmartTestsData.ts';
const prisma = new PrismaClient();
try {
  const tests = await prisma.investigation.findMany({ where: { isDeleted: false }, include: { parameters: { include: { ranges: true }, orderBy: { sortOrder: 'asc' } } }, orderBy: { name: 'asc' } });
  const rows: any[] = [];
  for (const test of tests) {
    const source = ALL_LABSMART_TESTS.find(s => `LS_${s.id}` === test.code);
    for (const parameter of test.parameters) {
      if (parameter.ranges.length) continue;
      const sourceParameters = source?.parameters?.length ? source.parameters : source ? [source] : [];
      const matches = sourceParameters.filter(p => p.name.trim().toLowerCase() === parameter.name.trim().toLowerCase() && (p.unit || source?.unit || '').trim().toLowerCase() === parameter.unit.trim().toLowerCase());
      const sourceNormal = matches.length === 1 ? matches[0].normalValues : undefined;
      const hasSource = Boolean(sourceNormal?.ranges?.length || sourceNormal?.textualNormal);
      rows.push({ testCode: test.code, testName: test.name, parameterId: parameter.id, parameter: parameter.name, unit: parameter.unit, source: matches.length === 1 ? 'bundled catalog, requires laboratory review' : 'no exact catalog match', candidateNormalValues: hasSource ? sourceNormal : null });
    }
  }
  console.log(JSON.stringify({ description: 'Unconfigured parameter reference values. Catalog values are candidates only and must be validated for this laboratory, method and unit.', generatedAt: new Date().toISOString(), count: rows.length, candidates: rows.filter(r => r.candidateNormalValues).length, rows }, null, 2));
} finally { await prisma.$disconnect(); }
