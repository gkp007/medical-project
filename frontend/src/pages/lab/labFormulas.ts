import { parseClinicalNumber } from '../../utils/parseClinicalNumber';

export interface CalculableParam {
  id: string;
  testId?: string;
  testName?: string;
  name: string;
  value: string;
  unit?: string;
  lower?: number;
  upper?: number;
  isCalculated?: boolean;
}

export interface FormulaSpec {
  key: string;
  label: string;
  decimals?: number;
  compute: (
    getVal: (aliases: string[]) => number | null,
    demographics: { ageYears: number; isFemale: boolean }
  ) => string | null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const ALIASES: Record<string, string[]> = {
  hb: ['hemoglobin', 'hb', 'haemoglobin'],
  rbc: ['total rbc count', 'rbc', 'rbc count'],
  hct: ['hematocrit value hct', 'hematocrit', 'hct', 'pcv', 'packed cell volume', 'packed cell volume pcv', 'hct pcv', 'packed cell volume hematocrit'],
  mcv: ['mean corpuscular volume mcv', 'mcv', 'mean corpuscular volume'],
  mch: ['mean cell haemoglobin mch', 'mean corpuscular hemoglobin mch', 'mch', 'mean corpuscular hemoglobin'],
  mchc: ['mean cell haemoglobin con mchc', 'mchc', 'mean corpuscular hemoglobin concentration'],
  neutrophils: ['neutrophils', 'neutrophil'],
  lymphocytes: ['lymphocytes', 'lymphocyte'],
  eosinophils: ['eosinophils', 'eosinophil'],
  monocytes: ['monocytes', 'monocyte'],
  basophils: ['basophils', 'basophil'],
  nlr: ['neutrophil lymphocyte ratio', 'nlr'],

  bili_total: ['serum bilirubin total', 'bilirubin total', 'total bilirubin'],
  bili_direct: ['serum bilirubin direct', 'bilirubin direct', 'direct bilirubin', 'bilirubin direct conjugated'],
  bili_indirect: ['serum bilirubin indirect', 'bilirubin indirect', 'indirect bilirubin'],
  sgot: ['sgot ast', 'ast sgot', 'sgot', 'ast'],
  sgpt: ['sgpt alt', 'alt sgpt', 'sgpt', 'alt'],
  sgot_sgpt: ['sgot sgpt', 'sgot sgpt ratio', 'ast alt ratio'],
  total_protein: ['serum protein', 'total protein'],
  albumin: ['serum albumin', 'albumin'],
  globulin: ['globulin', 'serum globulin'],
  ag_ratio: ['a g ratio', 'ag ratio'],

  urea: ['serum urea', 'blood urea', 'urea'],
  bun: ['bun', 'blood urea nitrogen bun', 'blood urea nitrogen'],
  creatinine: ['serum creatinine', 'creatinine'],
  egfr: ['egfr', 'estimated glomerular filtration rate'],
  egfr_cat: ['egfr category'],
  urea_creat: ['urea creatinine ratio'],
  bun_creat: ['bun creatinine ratio'],

  chol_total: ['total cholesterol', 'cholesterol total'],
  triglycerides: ['triglycerides', 'triglyceride', 'tg'],
  hdl: ['hdl cholesterol', 'hdl'],
  ldl: ['ldl cholesterol', 'ldl'],
  vldl: ['vldl cholesterol', 'vldl'],
  ldl_hdl: ['ldl hdl', 'ldl hdl ratio'],
  chol_hdl: ['total cholesterol hdl', 'cholesterol hdl ratio', 'tc hdl ratio'],
  tg_hdl: ['tg hdl', 'tg hdl ratio'],
  non_hdl: ['non hdl cholesterol', 'non hdl'],

  hba1c: ['hba1c', 'hba1c glycosylated hemoglobin', 'glycosylated hemoglobin'],
  eag: ['estimated average glucose', 'eag'],

  microalbumin_urine: ['microalbuminuria', 'microalbumin'],
  urine_creat: ['urinary creatinine'],
  uacr: ['urinary albumin creatinine ratio uacr', 'uacr', 'microalbumin creatinine ratio'],
  urine_vol_24h: ['24 hour urine volume'],
  urine_alb_24h: ['24 hours urinary albumin'],
};

const matchesAnyAlias = (paramName: string, aliasKeys: string[]): boolean => {
  const n = norm(paramName);
  return aliasKeys.some((k) => {
    const list = ALIASES[k] || [k];
    return list.includes(n);
  });
};

export const FORMULA_SPECS: FormulaSpec[] = [
  // CBC
  {
    key: 'mcv',
    label: 'MCV = (Hct * 10) / RBC in millions',
    decimals: 1,
    compute: (get) => {
      const hct = get(['hct']);
      const rbc = get(['rbc']);
      if (hct === null || rbc === null || rbc <= 0) return null;
      return ((hct * 10) / rbc).toFixed(1);
    },
  },
  {
    key: 'mch',
    label: 'MCH = (Hb * 10) / RBC in millions',
    decimals: 1,
    compute: (get) => {
      const hb = get(['hb']);
      const rbc = get(['rbc']);
      if (hb === null || rbc === null || rbc <= 0) return null;
      return ((hb * 10) / rbc).toFixed(1);
    },
  },
  {
    key: 'mchc',
    label: 'MCHC = (Hb * 100) / Hct',
    decimals: 1,
    compute: (get) => {
      const hb = get(['hb']);
      const hct = get(['hct']);
      if (hb === null || hct === null || hct <= 0) return null;
      return ((hb * 100) / hct).toFixed(1);
    },
  },
  {
    key: 'nlr',
    label: 'NLR = Neutrophils / Lymphocytes',
    decimals: 2,
    compute: (get) => {
      const n = get(['neutrophils']);
      const l = get(['lymphocytes']);
      if (n === null || l === null || l <= 0) return null;
      return (n / l).toFixed(2);
    },
  },

  // LFT
  {
    key: 'bili_indirect',
    label: 'Indirect Bilirubin = Total Bilirubin - Direct Bilirubin',
    decimals: 2,
    compute: (get) => {
      const total = get(['bili_total']);
      const direct = get(['bili_direct']);
      if (total === null || direct === null) return null;
      return Math.max(0, total - direct).toFixed(2);
    },
  },
  {
    key: 'sgot_sgpt',
    label: 'SGOT / SGPT = SGOT (AST) / SGPT (ALT)',
    decimals: 2,
    compute: (get) => {
      const sgot = get(['sgot']);
      const sgpt = get(['sgpt']);
      if (sgot === null || sgpt === null || sgpt <= 0) return null;
      return (sgot / sgpt).toFixed(2);
    },
  },
  {
    key: 'globulin',
    label: 'Globulin = Total Protein - Albumin',
    decimals: 2,
    compute: (get) => {
      const tp = get(['total_protein']);
      const alb = get(['albumin']);
      if (tp === null || alb === null) return null;
      return Math.max(0, tp - alb).toFixed(2);
    },
  },
  {
    key: 'ag_ratio',
    label: 'A/G Ratio = Albumin / Globulin',
    decimals: 2,
    compute: (get) => {
      const alb = get(['albumin']);
      let glob = get(['globulin']);
      if (glob === null) {
        const tp = get(['total_protein']);
        if (tp !== null && alb !== null) glob = Math.max(0, tp - alb);
      }
      if (alb === null || glob === null || glob <= 0) return null;
      return (alb / glob).toFixed(2);
    },
  },

  // KFT
  {
    key: 'bun',
    label: 'BUN = Serum Urea * 0.467',
    decimals: 2,
    compute: (get) => {
      const urea = get(['urea']);
      if (urea === null) return null;
      return (urea * 0.467).toFixed(2);
    },
  },
  {
    key: 'egfr',
    label: 'CKD-EPI Creatinine Equation (2021)',
    decimals: 2,
    compute: (get, { ageYears, isFemale }) => {
      const scr = get(['creatinine']);
      if (scr === null || scr <= 0 || ageYears <= 0) return null;
      const kappa = isFemale ? 0.7 : 0.9;
      const alpha = isFemale ? -0.241 : -0.302;
      const ratio = scr / kappa;
      const egfr =
        142 *
        Math.pow(Math.min(ratio, 1), alpha) *
        Math.pow(Math.max(ratio, 1), -1.2) *
        Math.pow(0.9938, ageYears) *
        (isFemale ? 1.012 : 1);
      return egfr.toFixed(2);
    },
  },
  {
    key: 'egfr_cat',
    label: 'KDIGO Stage from eGFR (G1-G5)',
    compute: (get, demographics) => {
      let egfr = get(['egfr']);
      if (egfr === null) {
        const computed = FORMULA_SPECS.find((f) => f.key === 'egfr')?.compute(get, demographics);
        if (computed) egfr = parseFloat(computed);
      }
      if (egfr === null || isNaN(egfr)) return null;
      if (egfr >= 90) return 'G1';
      if (egfr >= 60) return 'G2';
      if (egfr >= 45) return 'G3a';
      if (egfr >= 30) return 'G3b';
      if (egfr >= 15) return 'G4';
      return 'G5';
    },
  },
  {
    key: 'urea_creat',
    label: 'Urea / Creatinine Ratio = Serum Urea / Serum Creatinine',
    decimals: 2,
    compute: (get) => {
      const urea = get(['urea']);
      const scr = get(['creatinine']);
      if (urea === null || scr === null || scr <= 0) return null;
      return (urea / scr).toFixed(2);
    },
  },
  {
    key: 'bun_creat',
    label: 'BUN / Creatinine Ratio = BUN / Serum Creatinine',
    decimals: 2,
    compute: (get) => {
      let bun = get(['bun']);
      if (bun === null) {
        const urea = get(['urea']);
        if (urea !== null) bun = urea * 0.467;
      }
      const scr = get(['creatinine']);
      if (bun === null || scr === null || scr <= 0) return null;
      return (bun / scr).toFixed(2);
    },
  },

  // Lipid Profile
  {
    key: 'vldl',
    label: 'VLDL Cholesterol = Triglycerides / 5',
    decimals: 2,
    compute: (get) => {
      const tg = get(['triglycerides']);
      if (tg === null) return null;
      return (tg / 5).toFixed(2);
    },
  },
  {
    key: 'ldl',
    label: 'Friedewald: Total Cholesterol - HDL - (Triglycerides / 5)',
    decimals: 2,
    compute: (get) => {
      const tc = get(['chol_total']);
      const hdl = get(['hdl']);
      const tg = get(['triglycerides']);
      if (tc === null || hdl === null || tg === null) return null;
      return Math.max(0, tc - hdl - tg / 5).toFixed(2);
    },
  },
  {
    key: 'ldl_hdl',
    label: 'LDL / HDL = LDL Cholesterol / HDL Cholesterol',
    decimals: 2,
    compute: (get) => {
      let ldl = get(['ldl']);
      if (ldl === null) {
        const tc = get(['chol_total']);
        const hdl = get(['hdl']);
        const tg = get(['triglycerides']);
        if (tc !== null && hdl !== null && tg !== null) ldl = Math.max(0, tc - hdl - tg / 5);
      }
      const hdl = get(['hdl']);
      if (ldl === null || hdl === null || hdl <= 0) return null;
      return (ldl / hdl).toFixed(2);
    },
  },
  {
    key: 'chol_hdl',
    label: 'Total Cholesterol / HDL = Total Cholesterol / HDL Cholesterol',
    decimals: 2,
    compute: (get) => {
      const tc = get(['chol_total']);
      const hdl = get(['hdl']);
      if (tc === null || hdl === null || hdl <= 0) return null;
      return (tc / hdl).toFixed(2);
    },
  },
  {
    key: 'tg_hdl',
    label: 'TG / HDL = Triglycerides / HDL Cholesterol',
    decimals: 2,
    compute: (get) => {
      const tg = get(['triglycerides']);
      const hdl = get(['hdl']);
      if (tg === null || hdl === null || hdl <= 0) return null;
      return (tg / hdl).toFixed(2);
    },
  },
  {
    key: 'non_hdl',
    label: 'Non-HDL Cholesterol = Total Cholesterol - HDL Cholesterol',
    decimals: 2,
    compute: (get) => {
      const tc = get(['chol_total']);
      const hdl = get(['hdl']);
      if (tc === null || hdl === null) return null;
      return Math.max(0, tc - hdl).toFixed(2);
    },
  },

  // HbA1c & Urine
  {
    key: 'eag',
    label: 'eAG = 28.7 x HbA1c - 46.7',
    decimals: 2,
    compute: (get) => {
      const a1c = get(['hba1c']);
      if (a1c === null) return null;
      return (28.7 * a1c - 46.7).toFixed(2);
    },
  },
  {
    key: 'uacr',
    label: 'UACR = (Microalbuminuria / Urinary Creatinine) * 100',
    decimals: 2,
    compute: (get) => {
      const alb = get(['microalbumin_urine']);
      const cr = get(['urine_creat']);
      if (alb === null || cr === null || cr <= 0) return null;
      return ((alb / cr) * 100).toFixed(2);
    },
  },
  {
    key: 'urine_alb_24h',
    label: '24h Albumin = (Microalbumin mg/L * 24h Volume ml) / 1000',
    decimals: 2,
    compute: (get) => {
      const alb = get(['microalbumin_urine']);
      const vol = get(['urine_vol_24h']);
      if (alb === null || vol === null) return null;
      return ((alb * vol) / 1000).toFixed(2);
    },
  },
];

export const getFormulaForParam = (paramName: string): FormulaSpec | null => {
  for (const spec of FORMULA_SPECS) {
    if (matchesAnyAlias(paramName, [spec.key])) {
      return spec;
    }
  }
  return null;
};

export const parseAgeSex = (ageSex: string): { ageYears: number; isFemale: boolean } => {
  const ageMatch = ageSex.match(/(\d+(?:\.\d+)?)/);
  const ageYears = ageMatch ? parseFloat(ageMatch[1]) : 30;
  const isFemale = /\bF\b|female/i.test(ageSex);
  return { ageYears, isFemale };
};

export const recalculateParams = <T extends CalculableParam>(
  params: T[],
  ageSex: string,
  editedParamId?: string
): T[] => {
  const demographics = parseAgeSex(ageSex);
  const next = params.map((p) => ({ ...p }));

  // Two passes so chained formulas (e.g. Urea -> BUN -> BUN/Creatinine, TG -> VLDL -> LDL -> LDL/HDL, SCr -> eGFR -> eGFR Category) resolve cleanly
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < next.length; i++) {
      const target = next[i];
      // Do not overwrite the field the user just manually edited
      if (editedParamId && target.id === editedParamId) continue;

      const spec = getFormulaForParam(target.name);
      if (!spec) continue;

      const getVal = (aliases: string[]): number | null => {
        // Prefer same testId first, then fallback to any param in the case
        const sameTest = next.find(
          (p) => p.testId && p.testId === target.testId && matchesAnyAlias(p.name, aliases)
        );
        const match = sameTest || next.find((p) => matchesAnyAlias(p.name, aliases));
        if (!match || !match.value || !String(match.value).trim()) return null;
        const num = parseFloat(String(match.value).replace(/,/g, ''));
        return isNaN(num) ? null : num;
      };

      const computed = spec.compute(getVal, demographics);
      if (computed !== null) {
        target.value = computed;
        target.isCalculated = true;
      }
    }
  }

  return next;
};

export const getDlcSum = (params: CalculableParam[], testId?: string): number | null => {
  const dlcKeys = ['neutrophils', 'lymphocytes', 'eosinophils', 'monocytes', 'basophils'];
  const scoped = params.filter((p) => (!testId || p.testId === testId) && p.unit?.trim() === '%');
  let sum = 0;
  for (const key of dlcKeys) {
    const matched = scoped.filter((p) => matchesAnyAlias(p.name, [key]));
    if (matched.length !== 1 || !matched[0].value.trim()) return null;
    const num = parseClinicalNumber(matched[0].value);
    if (num === null) return null;
    sum += num;
  }
  return Math.round(sum * 100) / 100;
};

export const getMagnitudeWarning = (param: CalculableParam): string | null => {
  if (!param.value) return null;
  const num = parseClinicalNumber(String(param.value));
  if (num === null) return null;
  if (num < 0) {
    return `Negative value (${num}) is clinically invalid. Please verify the entered values (e.g., Total must be >= Direct/sub-fractions).`;
  }
  if (!param.lower || param.lower <= 0 || num <= 0) return null;
  if (param.lower >= 1000 && num < param.lower / 100) {
    const ratio = Math.round(param.lower / num);
    return `${num} is ${ratio} times lesser than ${param.lower}. Kindly double check the result before reporting.`;
  }
  return null;
};
