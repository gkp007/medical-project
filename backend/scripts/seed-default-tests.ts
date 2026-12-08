import { PrismaClient } from '@prisma/client';
import { ALL_LABSMART_TESTS } from '../../frontend/src/pages/manage/allLabsmartTestsData.ts';

const prisma = new PrismaClient();

const DEFAULT_SPECIMEN = 'Not specified';
const DEFAULT_CONTAINER = 'Standard Container';

function sourceRate(test: (typeof ALL_LABSMART_TESTS)[number]): number | null {
  const rate = test.ratelistEntries?.[0]?.fee ?? test.price;
  return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0 ? rate : null;
}

async function seedDefaultTests() {
  let created = 0;
  let alreadyExists = 0;
  let skippedWithoutPrice = 0;

  for (const test of ALL_LABSMART_TESTS) {
    const rate = sourceRate(test);
    if (rate === null) {
      skippedWithoutPrice += 1;
      console.warn(`Skipped ${test.name}: no default price is defined.`);
      continue;
    }

    const code = `LS_${test.id}`;
    const existing = await prisma.investigation.findFirst({
      where: {
        OR: [
          { code },
          { name: { equals: test.name.trim(), mode: 'insensitive' } },
        ],
      },
      select: { id: true, isDeleted: true },
    });

    if (existing) {
      if (existing.isDeleted) {
        await prisma.investigation.update({
          where: { id: existing.id },
          data: { isDeleted: false },
        });
      }
      alreadyExists += 1;
      continue;
    }

    const parameters = test.parameters?.length
      ? test.parameters.map((parameter, index) => ({
          code,
          name: parameter.name.trim() || test.name,
          unit: parameter.unit || test.unit || '',
          sortOrder: parameter.order ?? index + 1,
          isOptional: Boolean(parameter.isOptional),
          isRemoved: Boolean(parameter.isRemoved),
          inputType: parameter.inputType === 'decimal' ? 'Decimal' : parameter.inputType === 'text' ? 'Multi Line' : 'Single Line',
          defaultResult: parameter.defaultResult || null,
          groupBy: parameter.groupBy || null,
        }))
      : [{
          code,
          name: test.name,
          unit: test.unit || '',
          sortOrder: 1,
          isOptional: false,
          isRemoved: false,
          inputType: 'Single Line',
          defaultResult: test.defaultResultText || null,
          groupBy: null,
        }];

    await prisma.investigation.create({
      data: {
        code,
        name: test.name.trim(),
        department: test.category.trim(),
        testType: test.testType || 'Single parameter',
        displayNameInReport: test.displayNameInReport !== false,
        nestedTemplate: test.nestedTemplate || null,
        specimen: DEFAULT_SPECIMEN,
        container: DEFAULT_CONTAINER,
        rate,
        tatHours: 4,
        parameters: { create: parameters },
      },
    });
    created += 1;
  }

  console.log(JSON.stringify({ created, alreadyExists, skippedWithoutPrice }));
}

seedDefaultTests()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
