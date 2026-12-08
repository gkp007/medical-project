import { PrismaClient } from '@prisma/client';
import { LIBRARY_LAB_TESTS } from '../../frontend/src/pages/manage/libraryTestsData.ts';

const prisma = new PrismaClient();

async function seed() {
  for (const test of LIBRARY_LAB_TESTS) {
    await prisma.libraryTestCatalogue.upsert({
      where: { libraryId: test.libraryId },
      create: { libraryId: test.libraryId, name: test.name, category: test.category, specimen: test.sampleType || null },
      update: { name: test.name, category: test.category, specimen: test.sampleType || null },
    });
  }
  console.log(JSON.stringify({ seeded: LIBRARY_LAB_TESTS.length }));
}

seed().finally(() => prisma.$disconnect());
