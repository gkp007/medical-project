import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient({
  transactionOptions: { maxWait: 15000, timeout: 30000 },
});

async function main() {
  const catalogPath = process.argv.find((a) => a.endsWith('.json')) || 'C:/Users/hp/Downloads/labsmart-catalog-2026-12-10T00-51-57-479Z.json';
  const ls = JSON.parse(readFileSync(catalogPath, 'utf8'));

  const result = {
    ogctUpdated: false,
    semenRestored: 0,
    panelsCreated: 0,
    panelsSkipped: 0,
  };

  await db.$transaction(async (tx) => {
    // 1. Sync 6228951 (Oral Glucose Challenge Test)
    const ogctExisting = await tx.investigation.findFirst({
      where: {
        isDeleted: false,
        OR: [{ code: 'LS_6228951' }, { code: 'LIB_26' }, { name: 'Oral Glucose Challenge Test' }],
      },
      include: { parameters: { include: { ranges: true } } },
    });

    if (ogctExisting) {
      await tx.investigation.update({
        where: { id: ogctExisting.id },
        data: { code: 'LS_6228951', rate: ogctExisting.rate > 0 ? ogctExisting.rate : 100 },
      });
      const firstParam = ogctExisting.parameters[0];
      if (firstParam) {
        await tx.testParameter.update({
          where: { id: firstParam.id },
          data: { code: 'LS_6228951', unit: 'mg/dL' },
        });
        if (firstParam.ranges.length === 0) {
          await tx.parameterRange.create({
            data: {
              parameterId: firstParam.id,
              gender: 'Any',
              minAge: 0,
              maxAge: 120,
              lowerBound: 70,
              upperBound: 140,
              textualNormal: JSON.stringify({
                selectType: 'numeric_range',
                minAgeUnit: 'Years',
                maxAgeUnit: 'Years',
                displayRange: '70 - 140',
                source: 'Labsmart test account',
                sourceField: '9446790',
                sourceUnit: 'mg/dL',
              }),
            },
          });
        }
      }
      result.ogctUpdated = true;
    }

    // 2. Sync Semen Examination (LS_6228924) — restore Semen Fructose & Immotile to active (16 params)
    const semenRes = await tx.testParameter.updateMany({
      where: {
        investigation: { code: 'LS_6228924' },
        isRemoved: true,
        name: { in: ['Semen Fructose', 'Immotile'] },
      },
      data: { isRemoved: false },
    });
    result.semenRestored = semenRes.count;

    // 3. Import remaining Labsmart panels
    const invs = await tx.investigation.findMany({
      where: { isDeleted: false },
      select: { id: true, code: true, name: true, rate: true },
    });
    const byCode = new Map(invs.map((i) => [i.code, i]));
    const byName = new Map(invs.map((i) => [i.name.trim().toLowerCase(), i]));

    const existingPanels = await tx.testPanel.findMany({ select: { id: true, name: true, code: true } });
    const existingPanelNames = new Set(existingPanels.map((p) => p.name.trim().toLowerCase()));

    let nextOrder = existingPanels.length + 1;
    for (const p of ls.panels || []) {
      const name = String(p.catalogCells?.[1] || '').trim();
      if (!name) continue;
      if (existingPanelNames.has(name.toLowerCase())) {
        result.panelsSkipped++;
        continue;
      }

      const category = String(p.catalogCells?.[2] || 'Biochemistry').trim();
      const memberCodes: string[] = [];
      let sumRate = 0;

      for (const m of p.members || []) {
        const lsCode = `LS_${m.testId}`;
        const mName = String(m.cells?.[1] || '').trim().toLowerCase();
        const match = byCode.get(lsCode) || byName.get(mName);
        if (!match) {
          throw new Error(`Unresolved member "${m.cells?.[1]}" (${lsCode}) in panel "${name}"`);
        }
        memberCodes.push(match.code);
        sumRate += Number(match.rate) || 0;
      }

      const panelNum = String(p.rowId || '').replace(/[^0-9]/g, '') || String(nextOrder);
      const ratelistRaw = String(p.catalogCells?.[4] || name);
      const ratelistNames = ratelistRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await tx.testPanel.create({
        data: {
          name,
          code: `PANEL_${panelNum}`,
          category,
          department: category,
          testCount: memberCodes.length,
          testIds: JSON.stringify(memberCodes),
          panelPrice: sumRate,
          subheadings: JSON.stringify({
            order: nextOrder++,
            hideInterpretation: true,
            hideMethodInstrument: false,
            ratelistEntries: (ratelistNames.length ? ratelistNames : [name]).map((rName, idx) => ({
              sNo: idx + 1,
              name: rName,
              fee: sumRate,
            })),
          }),
        },
      });
      result.panelsCreated++;
    }
  });

  console.log(JSON.stringify(result));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
