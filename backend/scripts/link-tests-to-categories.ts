import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const remap: Record<string, string> = {
  Serology: 'Serology & Immunology',
  'Molecular Biology': 'Others',
  Pathology: 'Others',
  Radiology: 'Others',
};

async function run() {
  const categories = await prisma.testCategory.findMany({ select: { id: true, name: true } });
  const categoryByName = new Map(categories.map((category) => [category.name, category]));
  const tests = await prisma.investigation.findMany({ select: { id: true, department: true } });
  let updated = 0;

  for (const test of tests) {
    const categoryName = categoryByName.has(test.department) ? test.department : (remap[test.department] || 'Others');
    const category = categoryByName.get(categoryName);
    if (!category) throw new Error(`Missing category: ${categoryName}`);
    await prisma.investigation.update({ where: { id: test.id }, data: { department: category.name, categoryId: category.id } });
    updated += 1;
  }
  console.log(JSON.stringify({ linkedTests: updated }));
}

run().finally(() => prisma.$disconnect());
