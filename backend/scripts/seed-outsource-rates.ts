import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seed() {
  const tests = await prisma.investigation.findMany({
    where: { isDeleted: false, OR: [{ b2bRate: null }, { b2bRate: 0 }] },
    select: { id: true, rate: true },
  });
  await Promise.all(tests.map((test) => prisma.investigation.update({
    where: { id: test.id },
    data: { b2bRate: test.rate },
  })));
  console.log(JSON.stringify({ initializedOutsourceRates: tests.length }));
}

seed().finally(() => prisma.$disconnect());
