import { PrismaClient } from '@prisma/client';
import { TESTS_LIBRARY_DATA, PANELS_LIBRARY_DATA } from '../../frontend/src/pages/lab/interpretationsLibraryData';

const prisma = new PrismaClient();

async function main() {
  const all = [...PANELS_LIBRARY_DATA, ...TESTS_LIBRARY_DATA];
  let created = 0;
  let updated = 0;

  for (const item of all) {
    const testCode = `LIBRARY-${item.id}`;
    const content = (item.htmlContent || item.rawText || '').trim();
    if (!content) continue;

    const existing = await prisma.clinicalInterpretation.findFirst({ where: { testCode } });
    if (existing) {
      if (existing.content !== content || existing.title !== item.name) {
        await prisma.clinicalInterpretation.update({
          where: { id: existing.id },
          data: { title: item.name, content },
        });
        updated++;
      }
    } else {
      await prisma.clinicalInterpretation.create({
        data: {
          testCode,
          title: item.name,
          department: (item as any).category || 'Pathology',
          content,
        },
      });
      created++;
    }
  }

  console.log(`Synced ClinicalInterpretation: total=${all.length}, created=${created}, updated=${updated}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
