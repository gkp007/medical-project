import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PANELS_LIBRARY_DATA } from '../../frontend/src/pages/lab/interpretationsLibraryData.js';

const db = new PrismaClient();

const PANEL_TO_LIBRARY_NAME: Record<string, string> = {
  'complete blood count (cbc)': 'Complete Blood Count (CBC)',
  'cbc (with absolute counts)': 'Complete Blood Count (CBC)',
  'cbc with esr': 'Complete Blood Count (CBC)',
  'cbc with morphology': 'Complete Blood Count (CBC)',
  'liver function test (lft)': 'Liver Function Test (LFT)',
  'kidney function test (kft)': 'Kidney Function Test (KFT)',
  'kft without egfr': 'Kidney Function Test (KFT)',
  'lipid profile': 'Lipid Profile',
  'thyroid function test (tft)': 'Thyroid Function Test (TFT)',
  'free thyroid function test (ftft)': 'Thyroid Function Test (TFT)',
  'iron studies': 'Iron Studies',
  'coagulation profile': 'Coagulation Profile',
  'torch profile': 'Torch Profile',
  'electrolytes panel': 'Electrolytes Panel',
  'arthritis profile': 'Arthritis Profile',
  'protein fraction': 'Protein Fraction',
  'amh panel': 'AMH Panel',
  'pcod': 'PCOD',
};

async function main() {
  const libByName = new Map(PANELS_LIBRARY_DATA.map((x) => [x.name.trim().toLowerCase(), x.htmlContent]));
  const panels = await db.testPanel.findMany();
  let updated = 0;

  for (const panel of panels) {
    let meta: any = {};
    try {
      meta = panel.subheadings ? JSON.parse(panel.subheadings) : {};
    } catch {
      meta = {};
    }
    if (typeof meta.noteHtml === 'string' && meta.noteHtml.trim()) continue;

    const key = panel.name.trim().toLowerCase();
    const targetName = PANEL_TO_LIBRARY_NAME[key] || panel.name.trim();
    const html = libByName.get(key) || libByName.get(targetName.toLowerCase());
    if (!html) continue;

    await db.testPanel.update({
      where: { id: panel.id },
      data: {
        subheadings: JSON.stringify({
          ...meta,
          noteHtml: html,
        }),
      },
    });
    updated++;
    console.log('Updated interpretation for panel:', panel.name);
  }

  console.log(JSON.stringify({ updated, totalPanels: panels.length }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
