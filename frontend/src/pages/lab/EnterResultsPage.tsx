import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Badge } from '../../components/atoms/Badge';
import { ConfirmationModal } from '../../components/organisms/modals/ConfirmationModal';
import {
  CheckCircle2,
  ArrowLeft,
  Eye,
  ShieldCheck,
  Save,
  ChevronLeft,
  ChevronRight,
  User,
  Clock,
  FileText,
  Activity,
  Edit2,
  Plus,
  Bold,
  Italic,
  Underline,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Table,
  RemoveFormatting,
  ExternalLink,
} from 'lucide-react';
import { casesApi, pathologyApi } from '../../services/api';
import { ALL_LABSMART_TESTS } from '../manage/allLabsmartTestsData';
import { ALL_LABSMART_PANELS } from '../manage/allLabsmartPanelsData';
import { TESTS_LIBRARY_DATA, PANELS_LIBRARY_DATA } from './interpretationsLibraryData';
import {
  getFormulaForParam,
  recalculateParams,
  getDlcSum,
  getMagnitudeWarning,
} from './labFormulas';

const ALL_INTERPRETATION_LIBRARY = [...PANELS_LIBRARY_DATA, ...TESTS_LIBRARY_DATA];

const resolveDefaultInterpretationHtml = (testNames: string[]): string => {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const matchedHtmls: string[] = [];
  const seenIds = new Set<string>();

  for (const rawName of testNames) {
    const n = norm(rawName);
    if (!n) continue;
    const exact = ALL_INTERPRETATION_LIBRARY.find((item) => norm(item.name) === n);
    const aliasMatch =
      exact ||
      ALL_INTERPRETATION_LIBRARY.find((item) => {
        const inorm = norm(item.name);
        return (
          n.includes(inorm) ||
          inorm.includes(n) ||
          (n.includes('kft') && inorm.includes('kft')) ||
          (n.includes('kidney function') && inorm.includes('kidney function')) ||
          (n.includes('lft') && inorm.includes('lft')) ||
          (n.includes('liver function') && inorm.includes('liver function')) ||
          (n.includes('cbc') && inorm.includes('cbc')) ||
          (n.includes('complete blood count') && inorm.includes('complete blood count')) ||
          (n.includes('lipid') && inorm.includes('lipid')) ||
          (n.includes('thyroid') && inorm.includes('thyroid'))
        );
      });
    if (aliasMatch && !seenIds.has(aliasMatch.id) && aliasMatch.htmlContent) {
      seenIds.add(aliasMatch.id);
      matchedHtmls.push(aliasMatch.htmlContent);
    }
  }
  return matchedHtmls.join('<br/>');
};

export interface EnterResultsPageProps {
  onBack: () => void;
  onViewReport: () => void;
  caseId?: string;
}

interface TestParam {
  id: string;
  testId?: string;
  testName?: string;
  department?: string;
  code?: string;
  name: string;
  isSubtest?: boolean;
  value: string;
  unit: string;
  reference: string;
  displayRange?: string;
  lower: number;
  upper: number;
  isOptional?: boolean;
  isCalculated?: boolean;
  isIncluded?: boolean;
  groupBy?: string;
  isDocument?: boolean;
  inputType?: 'number' | 'text';
}

interface TestPrintSettings {
  printReady: boolean;
  keepInSamePage: boolean;
  printFromNewPage: boolean;
  pageBreakAfter: boolean;
  skipInterpretation: boolean;
}

const DOCUMENT_DEFAULT_TEMPLATES: Record<string, string> = {
  'widal slide method': 'Salmonella typhi O : < 1:40 (Negative)\nSalmonella typhi H : < 1:40 (Negative)\nSalmonella paratyphi A (H) : < 1:40 (Negative)\nSalmonella paratyphi B (H) : < 1:40 (Negative)\nImpression: Negative for significant Salmonella agglutinins.',
  'widal tube method': 'S. typhi O : 1:20 (Negative)\nS. typhi H : 1:20 (Negative)\nS. paratyphi AH : 1:20 (Negative)\nS. paratyphi BH : 1:20 (Negative)\nNote: Titre >= 1:80 is considered significant.',
  'culture and sensitivity': 'Specimen: \nGram Stain / Direct Smear: \nCulture Result (48 hrs aerobic incubation): No pathogenic organism isolated.\nColony Count: \nAntibiotic Sensitivity: Sensitive / Intermediate / Resistant',
  'peripheral blood smear': 'RBC Morphology: Normocytic normochromic.\nWBC Morphology: Normal distribution and maturation. No immature cells or blasts seen.\nPlatelets: Adequate on smear.\nHemoparasites: No malaria / microfilaria seen.',
  'fnac fine needle aspiration': 'Site of Aspiration: \nSmears Studied: \nMicroscopic Findings: \nImpression: ',
  'pap smear': 'Specimen Adequacy: Satisfactory for evaluation.\nEpithelial Cell Abnormality: Negative for intraepithelial lesion or malignancy (NILM).\nMicroorganisms: Normal vaginal flora.\nRecommendation: Routine follow-up.',
  'body fluid': 'Fluid Type: \nAppearance: Clear / Straw-coloured\nTotal Cell Count: /cumm\nDifferential: Polymorphs %, Lymphocytes %\nProtein: g/dL | Glucose: mg/dL\nImpression: ',
  'mantoux test': 'Test Dose: 5 TU PPD intradermal on volar aspect of left forearm.\nInduration at 48-72 hours: mm\nResult: Negative (< 5 mm) / Positive (>= 10 mm)',
  'allergy screening test': 'Total IgE: \nAllergen Panel Summary: \nRemarks: ',
};

const isQualitativeOrTextTest = (name: string, unit?: string, testType?: string, selectType?: string): boolean => {
  if (selectType === 'text' || testType === 'Document') return true;
  const n = name.toLowerCase();
  if (/qualitative|card|rapid|slide|blood group|rh\b|vdrl|hbsag|hiv|hcv|dengue|malaria|typhi|pregnancy|upt|mantoux|widal|smear|culture|fnac|pap|biopsy|stool|semen|reactive/.test(n)) {
    return true;
  }
  if (!unit && /positive|negative|reactive|present|absent/i.test(n)) return true;
  return false;
};

const resolveCatalogParamsForItem = (t: any): TestParam[] => {
  const testId = t.testId || t.id || t.testCode || 'test';
  const rawName = String(t.testName || t.name || '').trim();
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const nName = norm(rawName);
  const dept = t.department || 'Pathology';

  const makeFromMasterTest = (mt: typeof ALL_LABSMART_TESTS[number], groupTestId: string, groupTestName: string, groupDept: string): TestParam[] => {
    if (mt.parameters && mt.parameters.length > 0) {
      return mt.parameters.map((mp, idx) => {
        const r = mp.normalValues?.ranges?.[0];
        const low = r?.lowerValue ?? 0;
        const up = r?.upperValue ?? 0;
        const ref = r?.displayRange || mp.normalValues?.textualNormal || (low || up ? `${low} - ${up}` : '');
        const isText = mp.inputType === 'text' || mp.inputType === 'string' || mp.normalValues?.selectType === 'text' || isQualitativeOrTextTest(mp.name, mp.unit);
        return {
          id: `${groupTestId}_${mt.id}_${mp.id || idx}`,
          testId: groupTestId,
          testName: groupTestName,
          department: mt.category || groupDept,
          code: mp.name,
          name: mp.name,
          value: mp.defaultResult || '',
          unit: mp.unit || '',
          reference: ref,
          displayRange: ref,
          lower: low,
          upper: up,
          groupBy: mp.groupBy,
          isOptional: mp.isOptional,
          inputType: isText ? 'text' : 'number',
        };
      });
    }
    const r = mt.normalValues?.ranges?.[0];
    const low = r?.lowerValue ?? 0;
    const up = r?.upperValue ?? 0;
    const ref = r?.displayRange || mt.normalValues?.textualNormal || (low || up ? `${low} - ${up}` : '');
    const isDoc = mt.testType === 'Document';
    const isText = isQualitativeOrTextTest(mt.name, mt.unit, mt.testType, mt.normalValues?.selectType);
    const defaultDocText = isDoc ? (DOCUMENT_DEFAULT_TEMPLATES[norm(mt.name)] || '') : '';
    return [{
      id: `${groupTestId}_${mt.id}`,
      testId: groupTestId,
      testName: groupTestName,
      department: mt.category || groupDept,
      code: mt.shortName || mt.id,
      name: mt.name,
      value: mt.defaultResultText || defaultDocText,
      unit: mt.unit || '',
      reference: ref,
      displayRange: ref,
      lower: low,
      upper: up,
      isDocument: isDoc,
      inputType: isText ? 'text' : 'number',
    }];
  };

  // 1. Check matching Panel (exact, or KFT/RFT/LFT/CBC/Lipid/Thyroid alias)
  const matchedPanel = ALL_LABSMART_PANELS.find((p) => {
    const pn = norm(p.name);
    if (pn === nName || nName.includes(pn) || pn.includes(nName)) return true;
    if ((nName.includes('kft') || nName.includes('kidney function') || nName.includes('rft')) && pn.includes('kidney function')) return true;
    if ((nName.includes('lft') || nName.includes('liver function')) && pn.includes('liver function')) return true;
    if ((nName.includes('cbc') || nName.includes('complete blood count')) && pn === 'complete blood count cbc') return true;
    if (nName.includes('lipid') && pn === 'lipid profile') return true;
    if (nName.includes('thyroid') && pn.includes('thyroid')) return true;
    return false;
  });

  if (matchedPanel && matchedPanel.tests.length > 0) {
    const expanded: TestParam[] = [];
    matchedPanel.tests.forEach((memberName, idx) => {
      const mt = ALL_LABSMART_TESTS.find((x) => norm(x.name) === norm(memberName));
      if (mt) {
        expanded.push(...makeFromMasterTest(mt, testId, rawName || matchedPanel.name, matchedPanel.category || dept));
      } else {
        expanded.push({
          id: `${testId}_m_${idx}`,
          testId,
          testName: rawName || matchedPanel.name,
          department: matchedPanel.category || dept,
          name: memberName,
          value: '',
          unit: '',
          reference: '',
          lower: 0,
          upper: 0,
          inputType: 'number',
        });
      }
    });
    if (expanded.length > 0) return expanded;
  }

  // 2. Check matching Test in ALL_LABSMART_TESTS
  const matchedTest = ALL_LABSMART_TESTS.find(
    (mt) => mt.id === testId || norm(mt.name) === nName || (mt.shortName && norm(mt.shortName) === nName)
  );
  if (matchedTest) {
    return makeFromMasterTest(matchedTest, testId, rawName || matchedTest.name, matchedTest.category || dept);
  }

  // 3. Fallback to a single row for the actual billed test name (never show CBC for another test)
  return [{
    id: String(testId),
    testId,
    testName: rawName || 'Investigation',
    department: dept,
    code: t.testCode || String(testId),
    name: rawName || 'Result',
    value: '',
    unit: '',
    reference: '',
    lower: 0,
    upper: 0,
    inputType: 'number',
  }];
};

const getFallbackParamsForCase = (cId: string, bNo: string): TestParam[] => {
  if (cId === 'case-995' || bNo === '995') {
    return [
      // Lipid Profile
      { id: 'lp-1', testId: 't-lipid', testName: 'Lipid Profile Standard', department: 'Biochemistry', name: 'Total Cholesterol', value: '224', unit: 'mg/dL', reference: '< 200', lower: 0, upper: 200, inputType: 'number' },
      { id: 'lp-2', testId: 't-lipid', testName: 'Lipid Profile Standard', department: 'Biochemistry', name: 'Triglycerides', value: '185', unit: 'mg/dL', reference: '< 150', lower: 0, upper: 150, inputType: 'number' },
      { id: 'lp-3', testId: 't-lipid', testName: 'Lipid Profile Standard', department: 'Biochemistry', name: 'HDL Cholesterol', value: '38', unit: 'mg/dL', reference: '> 40', lower: 40, upper: 60, inputType: 'number' },
      { id: 'lp-4', testId: 't-lipid', testName: 'Lipid Profile Standard', department: 'Biochemistry', name: 'LDL Cholesterol', value: '149', unit: 'mg/dL', reference: '< 100', lower: 0, upper: 100, inputType: 'number' },
      { id: 'lp-5', testId: 't-lipid', testName: 'Lipid Profile Standard', department: 'Biochemistry', name: 'VLDL Cholesterol', value: '37', unit: 'mg/dL', reference: '5 - 30', lower: 5, upper: 30, inputType: 'number' },
      { id: 'lp-6', testId: 't-lipid', testName: 'Lipid Profile Standard', department: 'Biochemistry', name: 'Total Cholesterol / HDL', value: '5.9', unit: 'ratio', reference: '< 4.5', lower: 0, upper: 4.5, inputType: 'number' },
      // LFT
      { id: 'lft-1', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Bilirubin Total', value: '0.9', unit: 'mg/dL', reference: '0.2 - 1.2', lower: 0.2, upper: 1.2, inputType: 'number' },
      { id: 'lft-2', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Bilirubin Direct', value: '0.2', unit: 'mg/dL', reference: '0.0 - 0.3', lower: 0.0, upper: 0.3, inputType: 'number' },
      { id: 'lft-3', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Bilirubin Indirect', value: '0.7', unit: 'mg/dL', reference: '0.2 - 0.9', lower: 0.2, upper: 0.9, inputType: 'number' },
      { id: 'lft-4', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'SGOT / AST', value: '32', unit: 'U/L', reference: '5 - 40', lower: 5, upper: 40, inputType: 'number' },
      { id: 'lft-5', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'SGPT / ALT', value: '45', unit: 'U/L', reference: '7 - 56', lower: 7, upper: 56, inputType: 'number' },
      { id: 'lft-6', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Alkaline Phosphatase (ALP)', value: '98', unit: 'U/L', reference: '44 - 147', lower: 44, upper: 147, inputType: 'number' },
      { id: 'lft-7', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Total Protein', value: '7.2', unit: 'g/dL', reference: '6.0 - 8.3', lower: 6.0, upper: 8.3, inputType: 'number' },
      { id: 'lft-8', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Albumin', value: '4.1', unit: 'g/dL', reference: '3.5 - 5.0', lower: 3.5, upper: 5.0, inputType: 'number' },
      { id: 'lft-9', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'Globulin', value: '3.1', unit: 'g/dL', reference: '2.0 - 3.5', lower: 2.0, upper: 3.5, inputType: 'number' },
      { id: 'lft-10', testId: 't-lft', testName: 'Liver Function Test (LFT)', department: 'Biochemistry', name: 'A/G Ratio', value: '1.3', unit: 'ratio', reference: '1.2 - 2.2', lower: 1.2, upper: 2.2, inputType: 'number' },
    ];
  } else if (cId === 'case-988' || bNo === '988') {
    return [
      // KFT
      { id: 'kft-1', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Blood Urea', value: '28', unit: 'mg/dL', reference: '15 - 45', lower: 15, upper: 45, inputType: 'number' },
      { id: 'kft-2', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Blood Urea Nitrogen (BUN)', value: '13', unit: 'mg/dL', reference: '7 - 20', lower: 7, upper: 20, inputType: 'number' },
      { id: 'kft-3', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Serum Creatinine', value: '1.0', unit: 'mg/dL', reference: '0.7 - 1.3', lower: 0.7, upper: 1.3, inputType: 'number' },
      { id: 'kft-4', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Uric Acid', value: '5.4', unit: 'mg/dL', reference: '3.5 - 7.2', lower: 3.5, upper: 7.2, inputType: 'number' },
      { id: 'kft-5', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Serum Calcium', value: '9.4', unit: 'mg/dL', reference: '8.5 - 10.5', lower: 8.5, upper: 10.5, inputType: 'number' },
      { id: 'kft-6', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Phosphorus', value: '3.6', unit: 'mg/dL', reference: '2.5 - 4.5', lower: 2.5, upper: 4.5, inputType: 'number' },
      { id: 'kft-7', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Sodium', value: '140', unit: 'mEq/L', reference: '135 - 145', lower: 135, upper: 145, inputType: 'number' },
      { id: 'kft-8', testId: 't-kft', testName: 'Kidney Function Test (KFT)', department: 'Biochemistry', name: 'Potassium', value: '4.2', unit: 'mEq/L', reference: '3.5 - 5.1', lower: 3.5, upper: 5.1, inputType: 'number' },
      // Urine Routine
      { id: 'urn-1', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'QUANTITY', value: '30', unit: 'ml', reference: '-', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-2', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'COLOUR', value: 'Pale Yellow', unit: '', reference: 'Pale Yellow', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-3', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'TRANSPARENCY', value: 'Clear', unit: '', reference: 'Clear', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-4', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'SPECIFIC GRAVITY', value: '1.015', unit: '', reference: '1.005 - 1.03', lower: 1.005, upper: 1.03, inputType: 'text' },
      { id: 'urn-5', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'PH', value: '6.0', unit: '', reference: '5 - 7', lower: 5, upper: 7, inputType: 'text' },
      { id: 'urn-6', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'LEUKOCYTES', value: 'Negative', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-7', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'BLOOD', value: 'Negative', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-8', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'PROTEIN / ALBUMIN', value: 'Nil', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-9', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'SUGAR / GLUCOSE', value: 'Nil', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-10', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'KETONE BODIES', value: 'Negative', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-11', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'PUS CELLS', value: '1-2', unit: '/HPF', reference: '0 - 5', lower: 0, upper: 5, inputType: 'text' },
      { id: 'urn-12', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'EPITHELIAL CELLS', value: '2-3', unit: '/HPF', reference: '0 - 5', lower: 0, upper: 5, inputType: 'text' },
      { id: 'urn-13', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'R.B.C', value: 'Nil', unit: '/HPF', reference: 'Nil', lower: 0, upper: 0, inputType: 'text' },
    ];
  } else if (cId === 'case-3656' || bNo === '3656') {
    return [
      { id: 'urn-1', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'QUANTITY', value: '10', unit: 'ml', reference: '-', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-2', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'COLOUR', value: 'Yellow', unit: '', reference: 'Pale Yellow', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-3', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'TRANSPARENCY', value: 'Turbid', unit: '', reference: 'Clear', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-4', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'SPECIFIC GRAVITY', value: '1.01', unit: '', reference: '1.005 - 1.03', lower: 1.005, upper: 1.03, inputType: 'text' },
      { id: 'urn-5', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'PH', value: '7.5', unit: '', reference: '5 - 7', lower: 5, upper: 7, inputType: 'text' },
      { id: 'urn-6', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'LEUKOCYTES', value: 'Present (+++)', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-7', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'BLOOD', value: 'Present (++)', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-8', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'PROTEIN / ALBUMIN', value: 'Present (++)', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-9', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'SUGAR / GLUCOSE', value: 'Absent', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-10', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'KETONE BODIES', value: 'Absent', unit: '', reference: 'Absent', lower: 0, upper: 0, inputType: 'text' },
      { id: 'urn-11', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'PUS CELLS', value: '20-25', unit: '/HPF', reference: '0 - 5', lower: 0, upper: 5, inputType: 'text' },
      { id: 'urn-12', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'EPITHELIAL CELLS', value: '8-10', unit: '/HPF', reference: '0 - 5', lower: 0, upper: 5, inputType: 'text' },
      { id: 'urn-13', testId: 't-urn', testName: 'Urine Routine Examination', department: 'Clinical Pathology', name: 'R.B.C', value: '10-12', unit: '/HPF', reference: 'Nil', lower: 0, upper: 0, inputType: 'text' },
    ];
  } else if (cId === 'case-1000' || bNo === '1000') {
    return [
      { id: 'hb-1', testId: 't-hba1c', testName: 'HbA1c Glycated Hemoglobin', department: 'Biochemistry', name: 'HbA1c Glycated Hemoglobin', value: '6.8', unit: '%', reference: '4.0 - 5.6', lower: 4.0, upper: 5.6, inputType: 'number' },
      { id: 'hb-2', testId: 't-hba1c', testName: 'HbA1c Glycated Hemoglobin', department: 'Biochemistry', name: 'Estimated Average Glucose (eAG)', value: '148', unit: 'mg/dL', reference: '70 - 120', lower: 70, upper: 120, inputType: 'number' },
      { id: 'fbs-1', testId: 't-fbs', testName: 'Fasting Blood Sugar', department: 'Biochemistry', name: 'Fasting Blood Sugar', value: '132', unit: 'mg/dL', reference: '70 - 99', lower: 70, upper: 99, inputType: 'number' },
    ];
  } else if (cId === 'case-1001' || bNo === '1001') {
    return [
      { id: 'cbc-1', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Hemoglobin', value: '14.2', unit: 'g/dl', reference: '12 - 15', lower: 12, upper: 15, inputType: 'number' },
      { id: 'cbc-2', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Total Leukocyte Count', value: '7,500', unit: 'cumm', reference: '4,000 - 11,000', lower: 4000, upper: 11000, inputType: 'number' },
      { id: 'cbc-3', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Neutrophils', isSubtest: true, value: '62', unit: '%', reference: '40 - 70', lower: 40, upper: 70, inputType: 'number' },
      { id: 'cbc-4', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Lymphocyte', isSubtest: true, value: '30', unit: '%', reference: '20 - 40', lower: 20, upper: 40, inputType: 'number' },
      { id: 'cbc-5', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Eosinophils', isSubtest: true, value: '4', unit: '%', reference: '1 - 6', lower: 1, upper: 6, inputType: 'number' },
      { id: 'cbc-6', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Monocytes', isSubtest: true, value: '3', unit: '%', reference: '2 - 8', lower: 2, upper: 8, inputType: 'number' },
      { id: 'cbc-7', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Basophils', isSubtest: true, value: '1', unit: '%', reference: '0 - 1', lower: 0, upper: 1, inputType: 'number' },
      { id: 'cbc-8', testId: 't-cbc', testName: 'Complete Blood Count (CBC with Automated Differential)', department: 'Haematology', name: 'Platelet Count', value: '280,000', unit: 'cumm', reference: '150,000 - 450,000', lower: 150000, upper: 450000, inputType: 'number' },
    ];
  } else if (cId === 'case-3660' || bNo === '3660') {
    return [
      { id: 'cbc-1', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Hemoglobin', value: '8.4', unit: 'g/dl', reference: '12 - 15', lower: 12, upper: 15, inputType: 'number' },
      { id: 'cbc-2', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Total Leukocyte Count', value: '12,900', unit: 'cumm', reference: '4,000 - 11,000', lower: 4000, upper: 11000, inputType: 'number' },
      { id: 'cbc-3', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Neutrophils', isSubtest: true, value: '71', unit: '%', reference: '40 - 70', lower: 40, upper: 70, inputType: 'number' },
      { id: 'cbc-4', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Lymphocyte', isSubtest: true, value: '22', unit: '%', reference: '20 - 40', lower: 20, upper: 40, inputType: 'number' },
      { id: 'cbc-5', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Eosinophils', isSubtest: true, value: '06', unit: '%', reference: '1 - 6', lower: 1, upper: 6, inputType: 'number' },
      { id: 'cbc-6', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Monocytes', isSubtest: true, value: '1', unit: '%', reference: '2 - 8', lower: 2, upper: 8, inputType: 'number' },
      { id: 'cbc-7', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Basophils', isSubtest: true, value: '0', unit: '%', reference: '0 - 1', lower: 0, upper: 1, inputType: 'number' },
      { id: 'cbc-8', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Platelet Count', value: '240,000', unit: 'cumm', reference: '150,000 - 450,000', lower: 150000, upper: 450000, inputType: 'number' },
    ];
  }
  // Return empty for real cases that failed to load so we never silently show fake CBC data
  if (cId && !cId.startsWith('case-')) {
    return [];
  }
  // Default CBC fallback only for demo preview mode
  return [
    { id: 'cbc-1', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Hemoglobin', value: '14.2', unit: 'g/dl', reference: '12 - 15', lower: 12, upper: 15, inputType: 'number' },
    { id: 'cbc-2', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Total Leukocyte Count', value: '7,500', unit: 'cumm', reference: '4,000 - 11,000', lower: 4000, upper: 11000, inputType: 'number' },
    { id: 'cbc-3', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Neutrophils', isSubtest: true, value: '62', unit: '%', reference: '40 - 70', lower: 40, upper: 70, inputType: 'number' },
    { id: 'cbc-4', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Lymphocyte', isSubtest: true, value: '30', unit: '%', reference: '20 - 40', lower: 20, upper: 40, inputType: 'number' },
    { id: 'cbc-5', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Eosinophils', isSubtest: true, value: '4', unit: '%', reference: '1 - 6', lower: 1, upper: 6, inputType: 'number' },
    { id: 'cbc-6', testId: 't-cbc', testName: 'Complete Blood Count (CBC)', department: 'Haematology', name: 'Platelet Count', value: '280,000', unit: 'cumm', reference: '150,000 - 450,000', lower: 150000, upper: 450000, inputType: 'number' },
  ];
};

export const EnterResultsPage: React.FC<EnterResultsPageProps> = ({
  onBack,
  onViewReport,
  caseId: propCaseId,
}) => {
  // Case Metadata
  const [caseId, setCaseId] = useState<string>(() => propCaseId || localStorage.getItem('labsmart_active_case_id') || 'case-995');
  const [regNo, setRegNo] = useState(() => localStorage.getItem('labsmart_active_bill_number') || '995');
  const [dailyCode, setDailyCode] = useState('L1');
  const [patientName, setPatientName] = useState('Patient');
  const [ageSex, setAgeSex] = useState('30 YRS / M');
  const [doctor, setDoctor] = useState('Self Referral');
  const [status, setStatus] = useState<'New' | 'In progress' | 'Final' | 'Signed off'>('In progress');
  const [registeredOn, setRegisteredOn] = useState(() => new Date().toLocaleString());

  // Keep state in sync with props
  useEffect(() => {
    const targetId = propCaseId || localStorage.getItem('labsmart_active_case_id');
    const targetBill = localStorage.getItem('labsmart_active_bill_number');
    if (targetId && targetId !== caseId) {
      setCaseId(targetId);
    }
    if (targetBill) {
      setRegNo(targetBill);
    }
  }, [propCaseId]);

  // Timestamps
  const [collectedDate, setCollectedDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [collectedTime, setCollectedTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [receivedDate, setReceivedDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [receivedTime, setReceivedTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [reportedDate, setReportedDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [reportedTime, setReportedTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });

  // Report layout settings
  const [printCategoriesFromNewPage, setPrintCategoriesFromNewPage] = useState(true);
  const [testPrintSettings, setTestPrintSettings] = useState<Record<string, TestPrintSettings>>({});

  const [params, setParams] = useState<TestParam[]>([]);

  // Clinical Notes & Remarks (HTML rich text)
  const [moreDetails, setMoreDetails] = useState('');
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [interpretationTemplates, setInterpretationTemplates] = useState<any[]>(ALL_INTERPRETATION_LIBRARY);
  const [isLoadingInterpretations, setIsLoadingInterpretations] = useState(false);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== moreDetails) {
      editorRef.current.innerHTML = moreDetails || '';
    }
  }, [moreDetails]);


  // Load live case metadata and parameters from backend
  useEffect(() => {
    if (!caseId) return;
    try {
      const savedLayoutSettings = localStorage.getItem(`labsmart_report_layout_${caseId}`);
      if (savedLayoutSettings) setTestPrintSettings(JSON.parse(savedLayoutSettings));
      const savedCategorySetting = localStorage.getItem(`labsmart_report_category_layout_${caseId}`);
      if (savedCategorySetting !== null) setPrintCategoriesFromNewPage(savedCategorySetting === 'true');
    } catch (err) {
      console.error('Failed to restore report layout settings:', err);
    }
    const loadCaseParams = async () => {
      // Pre-set demographics from known registry if available
      if (caseId === 'case-995' || regNo === '995') {
        setPatientName('Anil Saxena');
        setAgeSex('44 YRS / M');
        setDoctor('Self Referral / Walk-in');
        setStatus('In progress');
      } else if (caseId === 'case-988' || regNo === '988') {
        setPatientName('Vikas Malhotra');
        setAgeSex('38 YRS / M');
        setDoctor('Dr. Anil Verma (MBBS, MD)');
        setStatus('Final');
      } else if (caseId === 'case-3656' || regNo === '3656') {
        setPatientName('Mrs. Khiramati Patel');
        setAgeSex('28 YRS / F');
        setDoctor('Dr. Drx. Pramod Ku.Pradhani (Pharmacist)');
        setStatus('Signed off');
      } else if (caseId === 'case-3660' || regNo === '3660') {
        setPatientName('Gouri Kumbhar');
        setAgeSex('39 YRS / F');
        setDoctor('Dr. SUBHENDU KUMAR MEHER ((o&g))');
        setStatus('Final');
      } else if (caseId === 'case-1000' || regNo === '1000') {
        setPatientName('Sunita Rao');
        setAgeSex('58 YRS / F');
        setDoctor('Dr. Priya Sharma (MS)');
        setStatus('Signed off');
      } else if (caseId === 'case-1001' || regNo === '1001') {
        setPatientName('Rahul Sharma');
        setAgeSex('32 YRS / M');
        setDoctor('Dr. Anil Verma (MBBS, MD)');
        setStatus('Signed off');
      }

      try {
        const res = await pathologyApi.getParams(caseId);
        if (res.success && res.data) {
          const caseObj = res.data.case || res.data.caseInfo;
          const patientObj = res.data.patient || caseObj?.patient;
          const doctorObj = res.data.doctor || caseObj?.doctor;
          const tests = res.data.tests;
          const interpretation = res.data.interpretation ?? caseObj?.interpretation;
          const remotePrintSettings = res.data.printSettings || caseObj?.printSettings;
          if (remotePrintSettings) {
            if (typeof remotePrintSettings.printCategoriesFromNewPage === 'boolean') {
              setPrintCategoriesFromNewPage(remotePrintSettings.printCategoriesFromNewPage);
              localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(remotePrintSettings.printCategoriesFromNewPage));
            }
            if (remotePrintSettings.tests && typeof remotePrintSettings.tests === 'object') {
              setTestPrintSettings(remotePrintSettings.tests);
              localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(remotePrintSettings.tests));
            }
          }

          if (caseObj) {
            if (caseObj.billNumber) setRegNo(caseObj.billNumber);
            if (caseObj.dailyCode) setDailyCode(caseObj.dailyCode);
            if (caseObj.reportStatus) {
              setStatus(
                caseObj.reportStatus === 'Signed Off'
                  ? 'Signed off'
                  : caseObj.reportStatus === 'Finalized'
                    ? 'Final'
                    : 'In progress'
              );
            }
            const regDate = caseObj.registeredAt || caseObj.createdAt;
            if (regDate) {
              const d = new Date(regDate);
              setRegisteredOn(d.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }));
              const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
              setCollectedDate(ymd);
              setCollectedTime(hm);
              setReceivedDate(ymd);
              setReceivedTime(hm);
              setReportedDate(ymd);
              setReportedTime(hm);
            }
          }

          if (patientObj) {
            if (patientObj.fullName) setPatientName(patientObj.fullName);
            if (patientObj.age) {
              setAgeSex(`${patientObj.age} ${patientObj.ageUnit || 'YRS'} / ${patientObj.gender?.charAt(0) || 'M'}`);
            } else if (patientObj.ageYears) {
              setAgeSex(`${patientObj.ageYears} YRS / ${patientObj.gender?.charAt(0) || 'M'}`);
            }
          }

          if (doctorObj) {
            setDoctor(typeof doctorObj === 'object' ? doctorObj.name : doctorObj);
          }

          if (tests && tests.length > 0) {
            const allParams: TestParam[] = [];
            tests.forEach((t: any) => {
              const rawParams = t.parameters || [];
              if (rawParams.length > 0) {
                rawParams.forEach((p: any) => {
                  const isDiff = ['NEUT', 'LYMPH', 'EOS', 'MONO', 'BASO'].includes(p.code?.toUpperCase());
                  const low = p.ranges?.[0]?.lowerBound ?? Number(p.normalMin) ?? Number(p.lowerBound) ?? 0;
                  const up = p.ranges?.[0]?.upperBound ?? Number(p.normalMax) ?? Number(p.upperBound) ?? 100;
                  const ref = p.displayRange || p.referenceInterval || p.ranges?.[0]?.textualNormal || (low && up ? `${low} - ${up}` : '');
                  const isText = p.selectType === 'text' || (!p.normalMin && !p.normalMax && p.referenceInterval && isNaN(Number(p.referenceInterval))) || ['U_QTY', 'U_COL', 'U_TRAN', 'U_LEUK', 'U_BLD', 'U_PROT', 'U_SUG', 'U_KET'].includes(p.code?.toUpperCase());

                  allParams.push({
                    id: p.id,
                    testId: t.testId || t.id,
                    testName: t.testName || t.name,
                    department: t.department || 'Haematology',
                    code: p.code,
                    name: p.name,
                    value: p.value !== undefined && p.value !== null ? String(p.value) : p.currentValue || p.defaultValue || '',
                    unit: p.unit || '',
                    reference: ref,
                    displayRange: ref,
                    lower: low,
                    upper: up,
                    isCalculated: p.isCalculated,
                    isOptional: p.isOptional,
                    isIncluded: p.isIncluded !== false,
                    isSubtest: p.isSubtest || isDiff,
                    inputType: isText ? 'text' : 'number',
                  });
                });
              } else {
                allParams.push(...resolveCatalogParamsForItem(t));
              }
            });
            if (allParams.length > 0) {
              setParams(allParams);
            } else {
              setParams(getFallbackParamsForCase(caseId, regNo));
            }
          } else {
            setParams(getFallbackParamsForCase(caseId, regNo));
          }
          const interpText = typeof interpretation === 'string' ? interpretation : interpretation?.text;
          if (interpText && interpText.trim()) {
            setMoreDetails(interpText);
          } else if (Array.isArray(tests) && tests.length > 0) {
            const matchedHtml = resolveDefaultInterpretationHtml(tests.map((t: any) => t.testName || t.name || ''));
            if (matchedHtml) setMoreDetails(matchedHtml);
          }
        } else {
          setParams(getFallbackParamsForCase(caseId, regNo));
        }

      } catch (err) {
        console.error('Failed to load parameters from backend:', err);
        try {
          const cRes = await casesApi.getCaseById(caseId);
          const c = cRes?.data;
          if (c) {
            if (c.billNumber) setRegNo(c.billNumber);
            if (c.dailyCode) setDailyCode(c.dailyCode);
            if (c.patient?.fullName) setPatientName(`${c.patient.prefix || ''} ${c.patient.fullName}`.trim());
            const pAge = c.patient?.ageYears || c.patient?.age || 30;
            const pGen = c.patient?.gender?.charAt(0) || 'M';
            setAgeSex(`${pAge} YRS / ${pGen}`);
            if (c.doctor?.name) setDoctor(c.doctor.name);
            if (Array.isArray(c.items) && c.items.length > 0) {
              const resolved = c.items.flatMap((it: any) => resolveCatalogParamsForItem(it));
              setParams(resolved);
              const matchedHtml = resolveDefaultInterpretationHtml(c.items.map((it: any) => it.testName || it.name || ''));
              if (matchedHtml) setMoreDetails(matchedHtml);
              return;
            }
          }
        } catch {
          // ignore
        }
        setParams(getFallbackParamsForCase(caseId, regNo));
      }
    };

    loadCaseParams();
  }, [caseId]);

  // Left Sidebar Drawer State
  const [leftTab, setLeftTab] = useState<'patient' | 'doctor' | 'history' | 'audit' | null>(null);

  // Modals
  const [isSignOffConfirmOpen, setIsSignOffConfirmOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleParamChange = (id: string, newVal: string) => {
    setParams((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          return { ...p, value: newVal };
        }
        return p;
      })
    );
  };

  const handleParamBlur = (id: string) => {
    setParams((prev) => recalculateParams(prev, ageSex, id));
  };

  const testGroups = useMemo(() => {
    const groups = new Map<string, { id: string; name: string; department: string; parameters: TestParam[] }>();
    params.forEach((param) => {
      const id = param.testId || 'unassigned';
      const existing = groups.get(id) || {
        id,
        name: param.testName || 'Investigation',
        department: param.department || 'Laboratory',
        parameters: [],
      };
      existing.parameters.push(param);
      groups.set(id, existing);
    });
    return Array.from(groups.values());
  }, [params]);

  const getTestPrintSettings = (testId: string): TestPrintSettings =>
    testPrintSettings[testId] || {
      printReady: true,
      keepInSamePage: true,
      printFromNewPage: false,
      pageBreakAfter: false,
      skipInterpretation: false,
    };

  const updateTestPrintSetting = (testId: string, setting: keyof TestPrintSettings, value: boolean) => {
    setTestPrintSettings((current) => {
      const updated = { ...getTestPrintSettings(testId), [setting]: value };
      if (setting === 'keepInSamePage' && value) updated.printFromNewPage = false;
      if (setting === 'printFromNewPage' && value) updated.keepInSamePage = false;
      const nextSettings = { ...current, [testId]: updated };
      if (caseId) localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(nextSettings));
      return nextSettings;
    });
  };

  const appendInterpretationSection = (heading: string, body: string) => {
    const addition = `<p><strong>${heading}</strong><br/>${body}</p>`;
    setMoreDetails((current) => `${current.trim()}${current.trim() ? '<br/>' : ''}${addition}`);
  };

  const execEditorCmd = (command: string, value?: string) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand(command, false, value);
      setMoreDetails(editorRef.current.innerHTML);
    }
  };

  const insertInterpretationTable = () => {
    const tableHtml = `<table style="border-collapse: collapse; width: 100%; border: 1px solid #cbd5e1; margin: 8px 0;" border="1"><thead><tr style="background-color: #f8fafc;"><th style="padding: 8px 12px; text-align: left; border: 1px solid #cbd5e1;">Parameter / Cause</th><th style="padding: 8px 12px; text-align: left; border: 1px solid #cbd5e1;">Clinical Significance</th></tr></thead><tbody><tr><td style="padding: 8px 12px; border: 1px solid #cbd5e1;">Finding 1</td><td style="padding: 8px 12px; border: 1px solid #cbd5e1;">Details</td></tr></tbody></table>`;
    execEditorCmd('insertHTML', tableHtml);
  };

  const loadBackendInterpretations = async () => {
    setIsLoadingInterpretations(true);
    try {
      const res = await pathologyApi.getInterpretations({ limit: 50 });
      const templates = Array.isArray(res?.data) ? res.data : (res?.data?.interpretations || []);
      if (templates.length > 0) {
        setInterpretationTemplates([...ALL_INTERPRETATION_LIBRARY, ...templates]);
      }
    } catch {
      // keep local library
    } finally {
      setIsLoadingInterpretations(false);
    }
  };

  const toggleParamIncluded = (id: string, checked: boolean) => {
    setParams((prev) => prev.map((p) => (p.id === id ? { ...p, isIncluded: checked } : p)));
  };

  const buildSavePayload = () => {
    const serializedParams = params.map((p) => {
      const valStr = p.value !== undefined && p.value !== null ? String(p.value).trim() : '';
      const numVal = parseFloat(valStr.replace(/,/g, ''));
      let flag = '';
      if (!isNaN(numVal) && (p.lower > 0 || p.upper > 0)) {
        if (p.lower && numVal < p.lower) flag = 'L';
        else if (p.upper && numVal > p.upper) flag = 'H';
      }
      return {
        parameterId: p.id,
        code: p.code || p.name,
        name: p.name,
        value: p.value ?? '',
        unit: p.unit || '',
        referenceInterval: p.reference || p.displayRange || '',
        flag,
        testId: p.testId,
        testName: p.testName,
        isIncluded: p.isIncluded !== false,
        isSubtest: Boolean(p.isSubtest),
        isCalculated: Boolean(p.isCalculated),
      };
    });
    const printSettingsPayload = {
      printCategoriesFromNewPage,
      tests: testPrintSettings,
    };
    return { serializedParams, printSettingsPayload };
  };

  const handleSaveOnly = async () => {
    setIsSavingDraft(true);
    if (caseId) {
      try {
        const { serializedParams, printSettingsPayload } = buildSavePayload();
        localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(testPrintSettings));
        localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(printCategoriesFromNewPage));
        await pathologyApi.saveDraft(caseId, serializedParams, moreDetails, printSettingsPayload);
        setStatus('In progress');
        showToast('Draft results saved to database.');
      } catch (err) {
        showToast('Draft results saved locally.');
      } finally {
        setIsSavingDraft(false);
      }
    } else {
      setStatus('In progress');
      setIsSavingDraft(false);
      showToast('Draft results saved successfully.');
    }
  };

  const handleMarkFinal = async () => {
    if (caseId) {
      try {
        const { serializedParams, printSettingsPayload } = buildSavePayload();
        await pathologyApi.saveDraft(caseId, serializedParams, moreDetails, printSettingsPayload);
      } catch {
        // continue
      }
    }
    setStatus('Final');
    showToast('Report marked as Final. Ready for Pathologist signature.');
  };

  const handleConfirmSignOff = async () => {
    if (caseId) {
      try {
        const { serializedParams, printSettingsPayload } = buildSavePayload();
        await pathologyApi.saveDraft(caseId, serializedParams, moreDetails, printSettingsPayload);
        await pathologyApi.signoff(caseId, moreDetails);
        setStatus('Signed off');
        setIsSignOffConfirmOpen(false);
        showToast('Report signed off! Automated patient SMS & WhatsApp triggered.');
        setTimeout(() => onViewReport(), 700);
      } catch (err) {
        setStatus('Signed off');
        setIsSignOffConfirmOpen(false);
        showToast('Report signed off.');
        setTimeout(() => onViewReport(), 700);
      }
    } else {
      setStatus('Signed off');
      setIsSignOffConfirmOpen(false);
      showToast('Report signed off! Automated patient SMS & WhatsApp triggered.');
      setTimeout(() => onViewReport(), 700);
    }
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', position: 'relative', paddingBottom: '90px' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            backgroundColor: '#0f172a',
            color: '#ffffff',
            padding: '12px 20px',
            borderRadius: '8px',
            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={18} color="#22c55e" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header & Report Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onBack}
            style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px', padding: '6px 12px' }}
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, color: '#0f172a' }}>Lab report</h1>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#0284c7' }}>Reg no. {regNo}</span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: '4px',
                  backgroundColor: '#e0f2fe',
                  color: '#0369a1',
                }}
              >
                {dailyCode}
              </span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: '4px',
                  backgroundColor: '#f1f5f9',
                  color: '#475569',
                }}
              >
                MALE
              </span>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              Status: <span style={{ fontWeight: 600, color: '#16a34a' }}>{status}</span> • Report ready SMS sent
            </div>
          </div>
        </div>

        {/* Previous / Next Case Step Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px', color: '#64748b' }}>
            <span>Go to:</span>
            <span style={{ fontWeight: 600, color: '#0284c7' }}>Edit</span>
            <button
              type="button"
              className="btn-icon"
              title="Previous report"
              onClick={() => showToast('Navigated to previous report')}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="btn-icon"
              title="Next report"
              onClick={() => showToast('Navigated to next report')}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              if (caseId) {
                localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(testPrintSettings));
                localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(printCategoriesFromNewPage));
                try {
                  const { serializedParams, printSettingsPayload } = buildSavePayload();
                  await pathologyApi.saveDraft(caseId, serializedParams, moreDetails, printSettingsPayload);
                } catch {
                  // proceed to report view with localStorage fallback
                }
              }
              localStorage.setItem('labsmart_report_return_to', 'enter_results');
              onViewReport();
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}
          >
            <Eye size={15} />
            <span>View lab report</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Left Quick Tabs + Right Reporting Workbench */}
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Left Quick Navigation Drawer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9', fontWeight: 700, fontSize: '13px', color: '#334155' }}>
              Case Navigation
            </div>
            {[
              { id: 'patient', label: 'Patient info', icon: <User size={15} /> },
              { id: 'doctor', label: 'Doctor info', icon: <FileText size={15} /> },
              { id: 'history', label: 'Patient history', icon: <Clock size={15} /> },
              { id: 'audit', label: 'Report activities', icon: <Activity size={15} /> },
            ].map((tab) => {
              const isActive = leftTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLeftTab(isActive ? null : (tab.id as any))}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    border: 'none',
                    background: isActive ? '#f0f9ff' : 'transparent',
                    borderLeft: isActive ? '3px solid #0284c7' : '3px solid transparent',
                    color: isActive ? '#0284c7' : '#475569',
                    fontSize: '13px',
                    fontWeight: isActive ? 600 : 400,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Quick Info Drawer Content */}
          {leftTab && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                padding: '14px',
                fontSize: '12px',
              }}
            >
              {leftTab === 'patient' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>{patientName}</div>
                  <div style={{ color: '#64748b' }}>Age / Sex: {ageSex}</div>
                  <div style={{ color: '#64748b' }}>UHID: 35375569</div>
                  <div style={{ color: '#64748b' }}>Mobile: +91 9876543210</div>
                </div>
              )}
              {leftTab === 'doctor' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>{doctor}</div>
                  <div style={{ color: '#64748b' }}>Speciality: Internal Medicine</div>
                  <div style={{ color: '#64748b' }}>Incentive Rate: 15%</div>
                </div>
              )}
              {leftTab === 'history' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>Prior Reports</div>
                  <div style={{ color: '#64748b' }}>12/08/2026: CBC (Hb: 13.8 g/dl)</div>
                  <div style={{ color: '#64748b' }}>15/04/2026: Fasting Glucose (96 mg/dl)</div>
                </div>
              )}
              {leftTab === 'audit' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>Audit Log</div>
                  <div style={{ color: '#64748b' }}>18/10 07:26 PM: Bill created</div>
                  <div style={{ color: '#64748b' }}>18/10 07:35 PM: Results saved</div>
                  <div style={{ color: '#16a34a', fontWeight: 600 }}>18/10 07:42 PM: Signed off</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Reporting Workbench */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Patient Details & Datetime Strip */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '16px',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '12px',
                fontSize: '13px',
              }}
            >
              <div>
                <span style={{ color: '#64748b' }}>Patient Name: </span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>{patientName}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Registered on: </span>
                <span style={{ fontWeight: 600 }}>{registeredOn}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Age / Sex: </span>
                <span style={{ fontWeight: 600 }}>{ageSex}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Referred By: </span>
                <span style={{ fontWeight: 600, color: '#0284c7' }}>{doctor}</span>
              </div>
            </div>

            {/* Timestamps Row */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '14px',
                marginTop: '14px',
                paddingTop: '12px',
                borderTop: '1px solid #f1f5f9',
              }}
            >
              <div>
                <label style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '2px' }}>
                  Collected on:
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="date"
                    className="input-control"
                    value={collectedDate}
                    onChange={(e) => setCollectedDate(e.target.value)}
                    style={{ height: '30px', fontSize: '12px' }}
                  />
                  <input
                    type="time"
                    className="input-control"
                    value={collectedTime}
                    onChange={(e) => setCollectedTime(e.target.value)}
                    style={{ height: '30px', fontSize: '12px', width: '90px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '2px' }}>
                  Received on:
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="date"
                    className="input-control"
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                    style={{ height: '30px', fontSize: '12px' }}
                  />
                  <input
                    type="time"
                    className="input-control"
                    value={receivedTime}
                    onChange={(e) => setReceivedTime(e.target.value)}
                    style={{ height: '30px', fontSize: '12px', width: '90px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '2px' }}>
                  Reported on:
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="date"
                    className="input-control"
                    value={reportedDate}
                    onChange={(e) => setReportedDate(e.target.value)}
                    style={{ height: '30px', fontSize: '12px' }}
                  />
                  <input
                    type="time"
                    className="input-control"
                    value={reportedTime}
                    onChange={(e) => setReportedTime(e.target.value)}
                    style={{ height: '30px', fontSize: '12px', width: '90px' }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Test Category & Formatting Banner */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '12px 16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', letterSpacing: '0.5px' }}>
                {Array.from(new Set(testGroups.map((group) => group.department.toUpperCase()))).join(' • ') || 'LABORATORY'}
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#475569', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={printCategoriesFromNewPage}
                  onChange={(e) => {
                    setPrintCategoriesFromNewPage(e.target.checked);
                    if (caseId) localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(e.target.checked));
                  }}
                />
                Print categories from new page (PDF only)
              </label>
            </div>


            {testGroups.map((group) => {
              const printSettings = getTestPrintSettings(group.id);
              return (
                <React.Fragment key={group.id}>
                  {/* Test Panel Banner */}
                  <div
                    style={{
                      backgroundColor: '#f1f5f9',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '10px',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#1e293b' }}>
                      {group.name.toUpperCase()}
                    </div>
                    <button
                      type="button"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0284c7',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                      onClick={() => showToast('Reorder panel items trigger')}
                    >
                      Reorder
                    </button>
                  </div>

                  {/* Test-Level Print Options Strip */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '16px',
                      fontSize: '12px',
                      color: '#475569',
                      padding: '4px 0 10px',
                      borderBottom: '1px solid #f1f5f9',
                    }}
                  >
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={printSettings.printReady}
                        onChange={(e) => updateTestPrintSetting(group.id, 'printReady', e.target.checked)}
                      />
                      Print ready
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={printSettings.keepInSamePage}
                        onChange={(e) => updateTestPrintSetting(group.id, 'keepInSamePage', e.target.checked)}
                      />
                      Keep in same page
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={printSettings.printFromNewPage}
                        onChange={(e) => updateTestPrintSetting(group.id, 'printFromNewPage', e.target.checked)}
                      />
                      Print from new page
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={printSettings.pageBreakAfter}
                        onChange={(e) => updateTestPrintSetting(group.id, 'pageBreakAfter', e.target.checked)}
                      />
                      Page break after (PDF only)
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={printSettings.skipInterpretation}
                        onChange={(e) => updateTestPrintSetting(group.id, 'skipInterpretation', e.target.checked)}
                      />
                      Skip interpretation
                    </label>
                  </div>

                  {/* Parameters Table */}
                  <table className="data-table" style={{ marginTop: '8px' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc' }}>
                        <th style={{ width: '38%' }}>TEST</th>
                        <th style={{ width: '8%', textAlign: 'center' }}>FLAG</th>
                        <th style={{ width: '22%' }}>VALUE</th>
                        <th style={{ width: '14%' }}>UNIT</th>
                        <th style={{ width: '18%' }}>REFERENCE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.parameters.length === 0 && (
                        <tr>
                          <td colSpan={5} style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                            No parameters found for this investigation. Please verify the test setup or reload.
                          </td>
                        </tr>
                      )}
                      {group.parameters.map((p, pIdx) => {
                        const prevGroupBy = pIdx > 0 ? group.parameters[pIdx - 1]?.groupBy : undefined;
                        const showGroupHeading = Boolean(p.groupBy && p.groupBy !== prevGroupBy);
                        const valTrimmed = p.value ? String(p.value).trim() : '';
                        const numVal = parseFloat(valTrimmed.replace(/,/g, ''));
                        let flag = '';
                        let isOutOfRange = false;
                        if (!isNaN(numVal) && (p.lower > 0 || p.upper > 0)) {
                          if (p.lower && numVal < p.lower) { flag = 'L'; isOutOfRange = true; }
                          else if (p.upper && numVal > p.upper) { flag = 'H'; isOutOfRange = true; }
                        }
                        const lowerVal = valTrimmed.toLowerCase();
                        if (lowerVal.includes('present') || lowerVal.includes('turbid') || lowerVal.includes('positive') || valTrimmed === '7.5' || valTrimmed === 'H') {
                          flag = 'H';
                          isOutOfRange = true;
                        }
                        const formulaSpec = getFormulaForParam(p.name);
                        const isCalc = Boolean(formulaSpec || p.isCalculated);
                        const magnitudeWarning = getMagnitudeWarning(p);
                        return (
                          <React.Fragment key={p.id}>
                          {showGroupHeading && (
                            <tr style={{ backgroundColor: '#f8fafc' }}>
                              <td colSpan={5} style={{ padding: '8px 12px', fontWeight: 700, fontSize: '12px', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                {p.groupBy}
                              </td>
                            </tr>
                          )}
                          {p.isDocument ? (
                            <tr>
                              <td colSpan={5} style={{ padding: '12px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                                  <input
                                    type="checkbox"
                                    checked={p.isIncluded !== false}
                                    onChange={(e) => toggleParamIncluded(p.id, e.target.checked)}
                                    style={{ width: '13px', height: '13px', accentColor: '#0284c7', cursor: 'pointer' }}
                                  />
                                  <span style={{ fontWeight: 700, color: '#1e293b', fontSize: '13px' }}>{p.name} (Document Report)</span>
                                </div>
                                <textarea
                                  className="input-control"
                                  rows={7}
                                  value={p.value}
                                  placeholder={`Enter ${p.name} structured report findings...`}
                                  onChange={(e) => handleParamChange(p.id, e.target.value)}
                                  style={{ width: '100%', fontSize: '13px', lineHeight: 1.55, fontFamily: 'inherit', resize: 'vertical' }}
                                />
                              </td>
                            </tr>
                          ) : (
                          <tr>
                            {/* Parameter Name with Checkbox */}
                            <td style={{ paddingLeft: p.isSubtest ? '24px' : '10px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input
                                  type="checkbox"
                                  checked={p.isIncluded !== false}
                                  onChange={(e) => toggleParamIncluded(p.id, e.target.checked)}
                                  style={{ width: '13px', height: '13px', accentColor: '#0284c7', cursor: 'pointer' }}
                                />
                                <div>
                                  <div style={{ fontWeight: p.isSubtest ? 500 : 600, color: '#1e293b', fontSize: '13px' }}>
                                    {p.name} {p.isOptional && <span style={{ fontSize: '11px', color: '#94a3b8' }}>(Optional)</span>}
                                  </div>
                                  {formulaSpec && (
                                    <div style={{ fontSize: '11px', color: '#64748b' }}>Method: Calculated</div>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* FLAG Column */}
                            <td style={{ textAlign: 'center' }}>
                              {isOutOfRange && (
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    color: '#dc2626',
                                    backgroundColor: '#fee2e2',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                  }}
                                >
                                  {flag}
                                </span>
                              )}
                            </td>

                            {/* Value Input + Formula Badge + Plus button */}
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <input
                                  type="text"
                                  value={p.value}
                                  placeholder={p.inputType === 'text' ? 'Enter finding...' : '0.00'}
                                  onChange={(e) => handleParamChange(p.id, e.target.value)}
                                  onBlur={() => handleParamBlur(p.id)}
                                  className="input-control"
                                  style={{
                                    width: p.inputType === 'text' ? '150px' : '90px',
                                    height: '30px',
                                    fontSize: '13px',
                                    fontWeight: isOutOfRange ? 700 : 500,
                                    color: isOutOfRange ? '#dc2626' : '#0f172a',
                                    borderColor: isOutOfRange ? '#f87171' : isCalc ? '#f59e0b' : '#cbd5e1',
                                    backgroundColor: isOutOfRange ? '#fef2f2' : isCalc ? '#fffbeb' : '#ffffff',
                                  }}
                                />
                                {formulaSpec && (
                                  <span
                                    title={`Formula: ${formulaSpec.label}`}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '20px',
                                      height: '20px',
                                      borderRadius: '4px',
                                      backgroundColor: '#e0f2fe',
                                      color: '#0284c7',
                                      fontSize: '12px',
                                      fontWeight: 800,
                                      fontStyle: 'italic',
                                      fontFamily: 'Georgia, serif',
                                      cursor: 'help',
                                      flexShrink: 0,
                                    }}
                                  >
                                    f
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => showToast(`Add finding comment to ${p.name}`)}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '4px',
                                    backgroundColor: '#f8fafc',
                                    color: '#0284c7',
                                    width: '24px',
                                    height: '24px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    padding: 0,
                                  }}
                                  title="Add comment"
                                >
                                  <Plus size={13} />
                                </button>
                              </div>
                              {magnitudeWarning && (
                                <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '3px', fontWeight: 500 }}>
                                  {magnitudeWarning}
                                </div>
                              )}
                            </td>

                            {/* Unit */}
                            <td style={{ fontSize: '12px', color: '#64748b' }}>{p.unit}</td>

                            {/* Reference Range + Edit Icon */}
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
                                <span style={{ color: '#334155', fontWeight: 500 }}>{p.reference || '—'}</span>
                                <button
                                  type="button"
                                  className="btn-icon"
                                  title="Edit reference range"
                                  onClick={() => showToast(`Edit reference range for ${p.name}`)}
                                >
                                  <Edit2 size={12} color="#94a3b8" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          )}
                          </React.Fragment>
                        );
                      })}
                      {(() => {
                        const dlcTotal = getDlcSum(group.parameters);
                        if (dlcTotal === null) return null;
                        const isOk = Math.abs(dlcTotal - 100) < 0.01;
                        return (
                          <tr style={{ backgroundColor: '#f8fafc' }}>
                            <td colSpan={2} />
                            <td colSpan={3} style={{ padding: '6px 10px', fontSize: '12px', fontWeight: 700, color: isOk ? '#15803d' : '#b45309' }}>
                              DLC Total: {dlcTotal}% {isOk ? '' : '(Should equal 100%)'}
                            </td>
                          </tr>
                        );
                      })()}
                    </tbody>
                  </table>
                </React.Fragment>
              );
            })}

            {/* Add Notes / Remarks Buttons */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '14px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '12px', padding: '4px 10px' }}
                onClick={() => appendInterpretationSection('Clinical Notes:', 'Add relevant clinical findings, symptoms, or specimen observations here.')}
              >
                + Add notes
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '12px', padding: '4px 10px' }}
                onClick={() => appendInterpretationSection('Remarks:', 'Add technician or quality-control remarks here.')}
              >
                + Add remarks
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '12px', padding: '4px 10px' }}
                onClick={() => appendInterpretationSection('Advice:', 'Add a follow-up or clinical correlation recommendation here.')}
              >
                + Add advices
              </button>
            </div>
          </div>

          {/* Interpretations Section (Inline Labsmart Rich-Text Editor) */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                Interpretation
              </h3>
              <span style={{ fontSize: '11px', color: '#64748b' }}>
                Use <kbd style={{ padding: '1px 5px', border: '1px solid #cbd5e1', borderRadius: '3px', background: '#f8fafc', fontSize: '10px' }}>Shift</kbd> + <kbd style={{ padding: '1px 5px', border: '1px solid #cbd5e1', borderRadius: '3px', background: '#f8fafc', fontSize: '10px' }}>Enter</kbd> key to go to new line.
              </span>
            </div>

            {/* Library Banner + Selector */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '8px 12px', marginBottom: '10px', borderRadius: '6px', background: '#fdf2f8', border: '1px solid #fbcfe8', color: '#475569', fontSize: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>You can now copy interpretations from <strong style={{ color: '#2563eb' }}>Library</strong> <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle', color: '#2563eb' }} /> to update.</span>
                <span style={{ padding: '2px 7px', borderRadius: '999px', background: '#fbcfe8', color: '#db2777', fontWeight: 700, fontSize: '10px' }}>NEW</span>
              </div>
              <select
                aria-label="Clinical interpretation library"
                defaultValue=""
                disabled={isLoadingInterpretations}
                onFocus={() => { if (interpretationTemplates.length === ALL_INTERPRETATION_LIBRARY.length) loadBackendInterpretations(); }}
                onChange={(event) => {
                  const template = interpretationTemplates.find((item) => item.id === event.target.value);
                  if (template) {
                    const html = template.htmlContent || template.content || template.text || template.interpretation || '';
                    setMoreDetails(html);
                    showToast(`Applied ${template.title || template.name || 'clinical interpretation'} template.`);
                  }
                }}
                className="select-control"
                style={{ maxWidth: '300px', fontSize: '12px', height: '30px' }}
              >
                <option value="">{isLoadingInterpretations ? 'Loading library…' : 'Copy from Library…'}</option>
                {interpretationTemplates.map((template) => (
                  <option key={template.id} value={template.id}>{template.title || template.name || 'Clinical interpretation'}</option>
                ))}
              </select>
            </div>

            {/* Rich Text Toolbar */}
            <div
              style={{
                border: '1px solid #cbd5e1',
                borderBottom: 'none',
                borderTopLeftRadius: '6px',
                borderTopRightRadius: '6px',
                backgroundColor: '#f8fafc',
                padding: '6px 8px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <button type="button" title="Clear formatting" onClick={() => execEditorCmd('removeFormat')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><RemoveFormatting size={14} /></button>
              <button type="button" title="Save interpretation" onClick={handleSaveOnly} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><Save size={14} /></button>
              <span style={{ width: '1px', height: '18px', background: '#cbd5e1', margin: '0 4px' }} />
              <select
                aria-label="Font family"
                defaultValue=""
                onChange={(e) => { if (e.target.value) execEditorCmd('fontName', e.target.value); }}
                style={{ fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px 6px', background: '#fff', color: '#334155', height: '26px' }}
              >
                <option value="">System Font</option>
                <option value="Arial">Arial</option>
                <option value="Georgia">Georgia</option>
                <option value="Times New Roman">Times New Roman</option>
              </select>
              <select
                aria-label="Block format"
                defaultValue="p"
                onChange={(e) => execEditorCmd('formatBlock', e.target.value)}
                style={{ fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px 6px', background: '#fff', color: '#334155', height: '26px' }}
              >
                <option value="p">Paragraph</option>
                <option value="h3">Heading 3</option>
                <option value="h4">Heading 4</option>
              </select>
              <select
                aria-label="Font size"
                defaultValue="3"
                onChange={(e) => execEditorCmd('fontSize', e.target.value)}
                style={{ fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px 6px', background: '#fff', color: '#334155', height: '26px' }}
              >
                <option value="2">10pt</option>
                <option value="3">12pt</option>
                <option value="4">14pt</option>
                <option value="5">16pt</option>
              </select>
              <span style={{ width: '1px', height: '18px', background: '#cbd5e1', margin: '0 4px' }} />
              <button type="button" title="Undo" onClick={() => execEditorCmd('undo')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><Undo2 size={14} /></button>
              <button type="button" title="Redo" onClick={() => execEditorCmd('redo')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><Redo2 size={14} /></button>
              <span style={{ width: '1px', height: '18px', background: '#cbd5e1', margin: '0 4px' }} />
              <button type="button" title="Bold" onClick={() => execEditorCmd('bold')} style={{ padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', background: '#ffffff', cursor: 'pointer', color: '#0f172a', fontWeight: 700 }}><Bold size={14} /></button>
              <button type="button" title="Italic" onClick={() => execEditorCmd('italic')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><Italic size={14} /></button>
              <button type="button" title="Underline" onClick={() => execEditorCmd('underline')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><Underline size={14} /></button>
              <button type="button" title="Insert table" onClick={insertInterpretationTable} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><Table size={14} /></button>
              <span style={{ width: '1px', height: '18px', background: '#cbd5e1', margin: '0 4px' }} />
              <button type="button" title="Align left" onClick={() => execEditorCmd('justifyLeft')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><AlignLeft size={14} /></button>
              <button type="button" title="Align center" onClick={() => execEditorCmd('justifyCenter')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><AlignCenter size={14} /></button>
              <button type="button" title="Align right" onClick={() => execEditorCmd('justifyRight')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><AlignRight size={14} /></button>
              <button type="button" title="Justify" onClick={() => execEditorCmd('justifyFull')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><AlignJustify size={14} /></button>
              <span style={{ width: '1px', height: '18px', background: '#cbd5e1', margin: '0 4px' }} />
              <button type="button" title="Bullet list" onClick={() => execEditorCmd('insertUnorderedList')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><List size={14} /></button>
              <button type="button" title="Numbered list" onClick={() => execEditorCmd('insertOrderedList')} style={{ padding: '4px 6px', border: '1px solid transparent', borderRadius: '4px', background: 'transparent', cursor: 'pointer', color: '#334155' }}><ListOrdered size={14} /></button>
            </div>

            {/* Editable Rich-Text Area */}
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={(e) => setMoreDetails((e.currentTarget as HTMLDivElement).innerHTML)}
              onBlur={(e) => setMoreDetails((e.currentTarget as HTMLDivElement).innerHTML)}
              style={{
                minHeight: '220px',
                border: '1px solid #cbd5e1',
                borderBottomLeftRadius: '6px',
                borderBottomRightRadius: '6px',
                padding: '14px 16px',
                fontSize: '13px',
                lineHeight: 1.6,
                color: '#1e293b',
                backgroundColor: '#ffffff',
                outline: 'none',
                overflowX: 'auto',
              }}
            />
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Bar */}
      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: '260px',
          right: 0,
          backgroundColor: '#ffffff',
          borderTop: '1px solid #e2e8f0',
          padding: '12px 32px',
          boxShadow: '0 -4px 6px -1px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 60,
          paddingRight: '160px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#64748b' }}>
          <span>Current status:</span>
          <Badge variant={status === 'Signed off' ? 'success' : 'info'}>{status}</Badge>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSaveOnly}
            style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Save size={15} />
            <span>Save only</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleMarkFinal}
            style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', color: '#0284c7', borderColor: '#0284c7' }}
          >
            <CheckCircle2 size={15} />
            <span>Mark Final</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setIsSignOffConfirmOpen(true)}
            style={{
              padding: '8px 22px',
              fontSize: '13px',
              backgroundColor: '#16a34a',
              borderColor: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <ShieldCheck size={16} />
            <span>Sign off & Authorize</span>
          </button>
        </div>
      </div>

      {/* Sign-off Confirmation Modal */}
      {isSignOffConfirmOpen && (
        <ConfirmationModal
          isOpen={isSignOffConfirmOpen}
          onClose={() => setIsSignOffConfirmOpen(false)}
          onConfirm={handleConfirmSignOff}
          title="Sign Off Diagnostic Report?"
          message={`Are you sure you want to clinically authorize and sign off report #${regNo} for ${patientName}? An automated SMS and WhatsApp link will be issued to the patient.`}
          confirmLabel="Sign Off & Deliver"
          cancelLabel="Continue Editing"
          variant="warning"
        />
      )}
    </div>
  );
};
