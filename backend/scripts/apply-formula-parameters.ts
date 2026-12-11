import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient({
  transactionOptions: { maxWait: 15000, timeout: 30000 },
});

const FORMULA_BY_CODE: Array<{ code: string; formula: string }> = [
  // CBC (Standard 20-param)
  { code: 'CBC_6228757', formula: '(CBC_6228756 * 10) / CBC_6228755' }, // MCV
  { code: 'CBC_6228758', formula: '(CBC_6228737 * 10) / CBC_6228755' }, // MCH
  { code: 'CBC_6228743', formula: '(CBC_6228737 * 100) / CBC_6228756' }, // MCHC
  // CBC Panel individual investigations (Complete Blood Count (CBC) & CBC (with absolute counts) panel members)
  { code: 'LS_6228757', formula: '(LS_6228756 * 10) / LS_6228755' }, // MCV
  { code: 'LS_6228758', formula: '(LS_6228737 * 10) / LS_6228755' }, // MCH
  { code: 'LS_6228743', formula: '(LS_6228737 * 100) / LS_6228756' }, // MCHC
  { code: 'LS_6228768', formula: 'LS_6228739_NEUT / LS_6228739_LYMPH' }, // Neutrophil Lymphocyte Ratio
  // CBC (with absolute counts)
  { code: 'CBCABS_6228757', formula: '(CBCABS_6228756 * 10) / CBCABS_6228755' }, // MCV
  { code: 'CBCABS_6228758', formula: '(CBCABS_6228737 * 10) / CBCABS_6228755' }, // MCH
  { code: 'CBCABS_6228743', formula: '(CBCABS_6228737 * 100) / CBCABS_6228756' }, // MCHC
  // HbA1c
  { code: 'HBA1C_6228808_9446537', formula: '28.7 * HBA1C_6228808_9446536 - 46.7' }, // eAG
  // LFT / Serum Protein
  { code: 'LS_6228778', formula: 'LS_6228776 - LS_6228777' }, // Serum Bilirubin (Indirect)
  { code: 'LS_6228810', formula: 'LS_6228783 - LS_6228784' }, // Globulin
  { code: 'LS_6228809', formula: 'LS_6228784 / LS_6228810' }, // A/G Ratio
  // Lipid Profile
  { code: 'LS_6228790', formula: 'LS_6228787 / 5' }, // VLDL Cholesterol
  { code: 'LS_6228789', formula: 'LS_6228786 - LS_6228788 - LS_6228790' }, // LDL Cholesterol
  { code: 'LS_6228791', formula: 'LS_6228789 / LS_6228788' }, // LDL / HDL
  { code: 'LS_6228792', formula: 'LS_6228786 / LS_6228788' }, // Total Cholesterol / HDL
  { code: 'LS_6228857', formula: 'LS_6228786 - LS_6228788' }, // Non-HDL cholesterol
  // KFT / Renal
  { code: 'LS_6228796', formula: 'LS_6228772 * 0.467' }, // BUN
  { code: 'LS_6228797', formula: 'LS_6228796 / LS_6228771' }, // BUN / Creatinine Ratio
  { code: 'LS_6228798', formula: 'LS_6228772 / LS_6228771' }, // Urea / Creatinine Ratio
];

const MULTI_PARAM_CODE_MAPS: Array<{
  investigationCode: string;
  params: Record<string, { code: string; isCalculated: boolean; formula: string | null }>;
}> = [
  {
    investigationCode: 'LS_6228739', // Differential Leucocyte Count (panel member)
    params: {
      Neutrophils: { code: 'LS_6228739_NEUT', isCalculated: false, formula: null },
      Lymphocyte: { code: 'LS_6228739_LYMPH', isCalculated: false, formula: null },
      Eosinophils: { code: 'LS_6228739_EOS', isCalculated: false, formula: null },
      Monocytes: { code: 'LS_6228739_MONO', isCalculated: false, formula: null },
      Basophils: { code: 'LS_6228739_BASO', isCalculated: false, formula: null },
    },
  },
  {
    investigationCode: 'LS_6228740', // Differential Leukocyte Count (Absolute count) (panel member, /cumm)
    params: {
      'Absolute Neutrophil Count (ANC)': { code: 'LS_6228740_ANC', isCalculated: true, formula: '(LS_6228738 * LS_6228739_NEUT) / 100' },
      'Absolute Lymphocyte Count (ALC)': { code: 'LS_6228740_ALC', isCalculated: true, formula: '(LS_6228738 * LS_6228739_LYMPH) / 100' },
      'Absolute Monocyte Count': { code: 'LS_6228740_AMC', isCalculated: true, formula: '(LS_6228738 * LS_6228739_MONO) / 100' },
      'Absolute Eosinophil Count': { code: 'LS_6228740_AEC', isCalculated: true, formula: '(LS_6228738 * LS_6228739_EOS) / 100' },
      'Absolute Basophil Count': { code: 'LS_6228740_ABC', isCalculated: true, formula: '(LS_6228738 * LS_6228739_BASO) / 100' },
    },
  },
  {
    investigationCode: 'LS_6228839', // RBC Indices
    params: {
      Hemoglobin: { code: 'LS_6228839_HB', isCalculated: false, formula: null },
      RBC: { code: 'LS_6228839_RBC', isCalculated: false, formula: null },
      'HCT/PCV': { code: 'LS_6228839_HCT', isCalculated: false, formula: null },
      MCV: { code: 'LS_6228839_MCV', isCalculated: true, formula: '(LS_6228839_HCT * 10) / LS_6228839_RBC' },
      MCH: { code: 'LS_6228839_MCH', isCalculated: true, formula: '(LS_6228839_HB * 10) / LS_6228839_RBC' },
      MCHC: { code: 'LS_6228839_MCHC', isCalculated: true, formula: '(LS_6228839_HB * 100) / LS_6228839_HCT' },
      'RDW-CV': { code: 'LS_6228839_RDW', isCalculated: false, formula: null },
    },
  },
  {
    investigationCode: 'LS_6228813', // Microalbumin Creatinine Ratio, Urine Random
    params: {
      Microalbuminuria: { code: 'LS_6228813_MA', isCalculated: false, formula: null },
      'Urinary creatinine': { code: 'LS_6228813_UC', isCalculated: false, formula: null },
      'Urinary Albumin Creatinine Ratio (UACR)': {
        code: 'LS_6228813_UACR',
        isCalculated: true,
        formula: '(LS_6228813_MA * 100) / LS_6228813_UC',
      },
    },
  },
  {
    investigationCode: 'LS_6228937', // Microalbumin, Urine 24 hours
    params: {
      '24 Hour Urine Volume': { code: 'LS_6228937_VOL', isCalculated: false, formula: null },
      Microalbumin: { code: 'LS_6228937_MA', isCalculated: false, formula: null },
      '24 Hours Urinary Albumin': {
        code: 'LS_6228937_24HR',
        isCalculated: true,
        formula: '(LS_6228937_VOL * LS_6228937_MA) / 1000',
      },
    },
  },
];

async function main() {
  let updatedCount = 0;
  await db.$transaction(async (tx) => {
    for (const item of FORMULA_BY_CODE) {
      const res = await tx.testParameter.updateMany({
        where: { code: item.code },
        data: { isCalculated: true, formula: item.formula },
      });
      updatedCount += res.count;
    }

    for (const group of MULTI_PARAM_CODE_MAPS) {
      const existing = await tx.testParameter.findMany({
        where: { investigation: { code: group.investigationCode } },
      });
      for (const p of existing) {
        const cfg = group.params[p.name.trim()];
        if (cfg) {
          await tx.testParameter.update({
            where: { id: p.id },
            data: { code: cfg.code, isCalculated: cfg.isCalculated, formula: cfg.formula },
          });
          if (cfg.isCalculated) updatedCount += 1;
        }
      }
    }
  });

  const totalCalculated = await db.testParameter.count({ where: { isCalculated: true } });
  console.log(JSON.stringify({ status: 'applied', updatedCount, totalCalculated }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
