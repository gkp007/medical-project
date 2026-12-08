import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const categories = [
  'Haematology',
  'Biochemistry',
  'Serology & Immunology',
  'Clinical Pathology',
  'Cytology',
  'Microbiology',
  'Endocrinology',
  'Histopathology',
  'Others',
  'Miscellaneous',
];

async function seed() {
  await prisma.testCategory.deleteMany({ where: { name: { in: ['test 1', 'test 2', 'test 3'] } } });
  await Promise.all(categories.map((name, index) => prisma.testCategory.upsert({
    where: { name },
    create: { name, code: name.toUpperCase().replace(/[^A-Z0-9]+/g, '_'), department: name, displayOrder: index + 1 },
    update: { department: name, displayOrder: index + 1 },
  })));
  console.log(JSON.stringify({ seeded: categories.length }));
}

seed().finally(() => prisma.$disconnect());
