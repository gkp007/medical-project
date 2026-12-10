import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
try {
  const tests = await prisma.investigation.findMany({
    where: { isDeleted: false },
    select: { code: true, name: true, testType: true, parameters: { select: { groupBy: true }, orderBy: { sortOrder: 'asc' } } },
    orderBy: { name: 'asc' },
  });
  const multi = tests.filter(t => t.parameters.length > 1);
  const configured = multi.filter(t => t.parameters.some(p => p.groupBy?.trim()));
  const review = multi.filter(t => !t.parameters.some(p => p.groupBy?.trim()));
  console.log(JSON.stringify({ totalTests: tests.length, multiParameterTests: multi.length, withGroups: configured.length, withoutGroupsForReview: review.map(t => ({ code: t.code, name: t.name, testType: t.testType, parameterCount: t.parameters.length })) }, null, 2));
} finally {
  await prisma.$disconnect();
}
