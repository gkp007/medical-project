import { NormalValuesEditor } from './NormalValuesEditor';
import { RichInterpretationEditor } from './RichInterpretationEditor';
import DOMPurify from 'dompurify';
import { formatPatientAge } from '../../utils/formatPatientAge';
import { parseClinicalNumber } from '../../utils/parseClinicalNumber';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Badge } from '../../components/atoms/Badge';
import { Modal } from '../../components/atoms/Modal';
import { ConfirmationModal } from '../../components/organisms/modals/ConfirmationModal';
import {
  CheckCircle2,
  ArrowLeft,
  Eye,
  ShieldCheck,
  Save,
  Loader2,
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
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { casesApi, mastersApi, pathologyApi } from '../../services/api';
import { ALL_LABSMART_TESTS } from '../manage/allLabsmartTestsData';
import { ALL_LABSMART_PANELS } from '../manage/allLabsmartPanelsData';
import { findCatalogPanel } from './catalogPanelMatch';
import { TESTS_LIBRARY_DATA, PANELS_LIBRARY_DATA } from './interpretationsLibraryData';
import {
  getMagnitudeWarning,
} from './labFormulas';

const ALL_INTERPRETATION_LIBRARY = [...PANELS_LIBRARY_DATA, ...TESTS_LIBRARY_DATA];

export interface EnterResultsPageProps {
  onBack: () => void;
  onViewReport: () => void;
  onSelectCase?: (id: string) => void;
  caseId?: string;
}

interface TestParam {
  snapshotParameter?: boolean;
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
  hasMatchedRange?: boolean;
  lowerOperator?: 'none' | 'gt' | 'gte';
  upperOperator?: 'none' | 'lt' | 'lte';
  isOptional?: boolean;
  isCalculated?: boolean;
  formula?: string | null;
  isIncluded?: boolean;
  groupBy?: string;
  isDocument?: boolean;
  remark?: string;
  showRemark?: boolean;
  inputType?: 'number' | 'text';
  isMultiLine?: boolean;
  defaultResult?: string;
  originalDefaultResult?: string;
  unitConflict?: { savedUnit: string; currentUnit: string } | null;
  unitConfirmed?: boolean;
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

const getQualitativeOptionsForParam = (
  name: string,
  testName = '',
  unit = '',
  defaultResult = ''
): Array<{ label: string; abnormal?: boolean }> | null => {
  const n = name.toLowerCase().trim();
  const t = testName.toLowerCase().trim();
  const u = unit.toLowerCase().trim();
  const d = defaultResult.trim();
  if (/semen/.test(t)) {
    if (/colour|color/.test(n)) {
      return [
        { label: 'Whitish' }, { label: 'Greyish White' },
        { label: 'Yellowish', abnormal: true }, { label: 'Reddish', abnormal: true },
      ];
    }
    if (/^ph$/.test(n)) {
      return [
        { label: 'Alkaline' }, { label: 'Neutral' }, { label: 'Acidic', abnormal: true },
      ];
    }
    if (/collection\s*at/.test(n)) {
      return [{ label: 'Lab' }, { label: 'Home' }, { label: 'Hospital' }];
    }
    if (/liquefaction/.test(n)) {
      return [
        { label: '< 30' }, { label: '30' }, { label: '45' },
        { label: '60', abnormal: true }, { label: '> 60', abnormal: true },
      ];
    }
    if (/viscosity/.test(n)) {
      return [
        { label: 'Normal' }, { label: 'Abnormal', abnormal: true },
        { label: 'Thick', abnormal: true }, { label: 'Watery', abnormal: true },
      ];
    }
    if (/rapid\s*progressive|sluggish\s*progressive|non\s*progressive|immotile/.test(n)) {
      return [
        { label: '0' }, { label: '5' }, { label: '10' }, { label: '15' },
        { label: '20' }, { label: '25' }, { label: '30' }, { label: '35' },
        { label: '40' }, { label: '50' }, { label: '60' }, { label: '70' }, { label: '80' },
      ];
    }
  }
  if (/abo group/.test(n)) {
    return [{ label: 'A' }, { label: 'B' }, { label: 'AB' }, { label: 'O' }];
  }
  if (/blood group/.test(n)) {
    return [
      { label: 'A Positive (A+)' }, { label: 'A Negative (A-)' },
      { label: 'B Positive (B+)' }, { label: 'B Negative (B-)' },
      { label: 'AB Positive (AB+)' }, { label: 'AB Negative (AB-)' },
      { label: 'O Positive (O+)' }, { label: 'O Negative (O-)' },
    ];
  }
  if (/rh\b|rhesus/.test(n) && !/rheumatoid/.test(n)) {
    return [{ label: 'Positive' }, { label: 'Negative' }];
  }
  if (/vdrl|rpr|syphilis/.test(n) || /vdrl|rpr|syphilis/.test(t)) {
    return [{ label: 'Non-Reactive' }, { label: 'Reactive', abnormal: true }];
  }
  if (/sample\s*type/.test(n)) {
    return [
      { label: 'Sputum' }, { label: 'Urine' }, { label: 'Pus' },
      { label: 'Pleural Fluid' }, { label: 'Ascitic Fluid' }, { label: 'CSF' }, { label: 'Blood' },
    ];
  }
  if (/colour|color/.test(n)) {
    return [
      { label: 'Pale Yellow' }, { label: 'Yellow' }, { label: 'Dark Yellow', abnormal: true },
      { label: 'Reddish', abnormal: true }, { label: 'Whitish' }, { label: 'Brown', abnormal: true },
    ];
  }
  if (/transparency|appearance/.test(n)) {
    return [
      { label: 'Clear' }, { label: 'Slightly Turbid', abnormal: true }, { label: 'Turbid', abnormal: true },
    ];
  }
  if (/ph\s*\(reaction\)|^reaction$/.test(n)) {
    return [{ label: 'Acidic' }, { label: 'Alkaline' }, { label: 'Neutral' }];
  }
  if (/urine|stool|fluid/.test(t) || /urine|stool/.test(n)) {
    if (/leukocyte|blood\b|protein|albumin|sugar|glucose|ketone|bilirubin|urobilinogen|nitrite|bile\s*salt|bile\s*pigment|reducing/.test(n)) {
      return [
        { label: 'Absent' }, { label: 'Negative' },
        { label: 'Trace', abnormal: true }, { label: 'Present (+)', abnormal: true },
        { label: 'Present (++)', abnormal: true }, { label: 'Present (+++)', abnormal: true },
      ];
    }
    if (/r\.b\.c|rbcs|pus cell|epith|casts|crystal|bacteria|others|coagulum/.test(n)) {
      return [
        { label: 'Absent' }, { label: 'Nil' }, { label: 'Occasional' },
        { label: '1 - 2' }, { label: '2 - 4' }, { label: '4 - 6', abnormal: true },
        { label: 'Plenty', abnormal: true }, { label: 'Present', abnormal: true },
      ];
    }
  }
  if (/widal|salmonella|paratyphi|typhi\s*\(?[ohab]\)?|\"o\"\s*antigen|\"h\"\s*antigen/.test(n) || /widal/.test(t)) {
    return [
      { label: '1:80', abnormal: true },
      { label: '1:160', abnormal: true },
      { label: '1:320', abnormal: true },
      { label: 'Negative' },
    ];
  }
  if (/qualitative|card|rapid|hbsag|hiv|hcv|dengue|malaria|typhi|pregnancy|upt|mantoux|aso|crp|ra factor|rheumatoid|sickling|occult|plasmodium|anti-hav|anti-hev|troponin|drvvt|glucose-6-phosphate|g6pd|acid\s*-?\s*fast|afb|filarial/.test(n) || /card|rapid|hbsag|hiv|hcv|dengue|malaria|typhi|pregnancy|upt|sickling|occult|anti-hav|anti-hev|troponin|acid\s*-?\s*fast|afb|filarial/.test(t)) {
    return [
      { label: 'Negative' },
      { label: 'Positive', abnormal: true },
      { label: 'Non-Reactive' },
      { label: 'Reactive', abnormal: true },
    ];
  }
  if (/mg\/dl|g\/dl|iu\/l|u\/l|%|fl|pg|cumm|mmol|meq|ng\/ml|pg\/ml|µ|ug|seconds|minutes|mm\/hr|lakh|million/.test(u)) {
    return null;
  }
  if (d && Number.isNaN(Number(d))) {
    const base: Array<{ label: string; abnormal?: boolean }> = [{ label: d }];
    if (!/negative/i.test(d)) base.push({ label: 'Negative' });
    if (!/positive/i.test(d)) base.push({ label: 'Positive', abnormal: true });
    return base;
  }
  return null;
};

interface QualOption {
  label: string;
  abnormal?: boolean;
}

interface QualitativeDropdownProps {
  paramId: string;
  value: string;
  defaultOptions: QualOption[];
  disabled: boolean;
  onChange: (val: string) => void;
  onNotify: (msg: string) => void;
}

const QualitativeDropdown: React.FC<QualitativeDropdownProps> = ({
  paramId,
  value,
  defaultOptions,
  disabled,
  onChange,
  onNotify,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [options, setOptions] = useState<QualOption[]>(defaultOptions);
  const [loadedFromBackend, setLoadedFromBackend] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newAbnormal, setNewAbnormal] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editAbnormal, setEditAbnormal] = useState(false);
  const [deleteConfirmIdx, setDeleteConfirmIdx] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsAdding(false);
        setEditingIdx(null);
        setDeleteConfirmIdx(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const ensureLoaded = async () => {
    if (loadedFromBackend) return;
    setLoadedFromBackend(true);
    try {
      const res = await mastersApi.getParameterQualOptions(paramId);
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        setOptions(res.data);
      }
    } catch {}
  };

  const persistOptions = async (next: QualOption[]) => {
    setOptions(next);
    try {
      await mastersApi.saveParameterQualOptions(paramId, next);
    } catch {
      onNotify('Failed to save option changes to backend.');
    }
  };

  const selectedOpt = options.find((o) => o.label === value);
  const isSelectedAbnormal = Boolean(selectedOpt?.abnormal);

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '180px' }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (!isOpen) ensureLoaded();
          setIsOpen((prev) => !prev);
        }}
        className="select-control"
        style={{
          width: '100%',
          height: '30px',
          fontSize: '13px',
          fontWeight: isSelectedAbnormal ? 700 : 500,
          color: isSelectedAbnormal ? '#dc2626' : value ? '#0f172a' : '#64748b',
          borderColor: isSelectedAbnormal ? '#f87171' : '#cbd5e1',
          backgroundColor: isSelectedAbnormal ? '#fef2f2' : '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 8px',
          cursor: disabled ? 'not-allowed' : 'pointer',
          textAlign: 'left',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {value || 'Select result…'}
        </span>
        <span style={{ fontSize: '10px', color: '#64748b', marginLeft: '6px' }}>▾</span>
      </button>

      {isOpen && !disabled && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: '3px',
            width: '260px',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
            zIndex: 60,
            overflow: 'hidden',
          }}
        >
          <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
            {options.map((opt, idx) => (
              <div
                key={`${opt.label}-${idx}`}
                style={{
                  borderBottom: '1px solid #f1f5f9',
                  padding: '6px 10px',
                  backgroundColor: value === opt.label ? '#f8fafc' : '#ffffff',
                }}
              >
                {editingIdx === idx ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <input
                      type="text"
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className="input-control"
                      style={{ height: '26px', fontSize: '12px', padding: '2px 6px' }}
                      autoFocus
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: editAbnormal ? '#dc2626' : '#475569', fontWeight: 600, cursor: 'pointer' }}>
                        <input type="checkbox" checked={editAbnormal} onChange={(e) => setEditAbnormal(e.target.checked)} />
                        Abnormal
                      </label>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          onClick={async () => {
                            const trimmed = editLabel.trim();
                            if (!trimmed) return;
                            const next = options.map((o, i) => (i === idx ? { label: trimmed, abnormal: editAbnormal } : o));
                            await persistOptions(next);
                            if (value === opt.label) onChange(trimmed);
                            setEditingIdx(null);
                          }}
                          style={{ border: 'none', background: '#2563eb', color: '#fff', borderRadius: '4px', padding: '2px 8px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIdx(null)}
                          style={{ border: '1px solid #cbd5e1', background: '#fff', color: '#475569', borderRadius: '4px', padding: '2px 6px', fontSize: '11px', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                ) : deleteConfirmIdx === idx ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '11px' }}>
                    <span style={{ color: '#991b1b', fontWeight: 600 }}>Delete &quot;{opt.label}&quot;?</span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = options.filter((_, i) => i !== idx);
                          await persistOptions(next);
                          if (value === opt.label) onChange('');
                          setDeleteConfirmIdx(null);
                        }}
                        style={{ border: 'none', background: '#dc2626', color: '#fff', borderRadius: '4px', padding: '2px 8px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmIdx(null)}
                        style={{ border: '1px solid #cbd5e1', background: '#fff', color: '#475569', borderRadius: '4px', padding: '2px 6px', fontSize: '11px', cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(opt.label);
                        setIsOpen(false);
                      }}
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        border: 'none',
                        background: 'none',
                        padding: '2px 0',
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontSize: '12px',
                        color: '#1e293b',
                        fontWeight: value === opt.label ? 700 : 500,
                      }}
                    >
                      <span>{opt.label}</span>
                      {opt.abnormal && (
                        <span style={{ fontSize: '11px', color: '#dc2626', fontWeight: 600 }}>
                          Abnormal
                        </span>
                      )}
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <button
                        type="button"
                        title="Edit option"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingIdx(idx);
                          setEditLabel(opt.label);
                          setEditAbnormal(Boolean(opt.abnormal));
                          setDeleteConfirmIdx(null);
                        }}
                        style={{ border: 'none', background: 'none', padding: '2px', color: '#64748b', cursor: 'pointer', display: 'inline-flex' }}
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        type="button"
                        title="Delete option"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmIdx(idx);
                          setEditingIdx(null);
                        }}
                        style={{ border: 'none', background: 'none', padding: '2px', color: '#64748b', cursor: 'pointer', display: 'inline-flex' }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* + Add new footer */}
          <div style={{ borderTop: '1px solid #e2e8f0', padding: '10px 12px', backgroundColor: '#ffffff' }}>
            {isAdding ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="Enter value..."
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="input-control"
                  style={{ height: '32px', fontSize: '13px', padding: '4px 10px' }}
                  autoFocus
                />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#334155', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newAbnormal}
                    onChange={(e) => setNewAbnormal(e.target.checked)}
                    style={{ width: '14px', height: '14px', cursor: 'pointer' }}
                  />
                  <span>Abnormal</span>
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={async () => {
                      const trimmed = newLabel.trim();
                      if (!trimmed) return;
                      const next = [...options, { label: trimmed, abnormal: newAbnormal }];
                      await persistOptions(next);
                      onChange(trimmed);
                      setNewLabel('');
                      setNewAbnormal(false);
                      setIsAdding(false);
                      setIsOpen(false);
                    }}
                    style={{ border: 'none', background: '#2563eb', color: '#fff', borderRadius: '5px', padding: '5px 14px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAdding(false);
                      setNewLabel('');
                      setNewAbnormal(false);
                    }}
                    style={{ border: '1px solid #cbd5e1', background: '#fff', color: '#334155', borderRadius: '5px', padding: '5px 12px', fontSize: '12px', fontWeight: 500, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAdding(true)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: 'none',
                  background: 'none',
                  padding: '2px 0',
                  color: '#2563eb',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Plus size={13} />
                <span>Add new</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface MultiLineEditorProps {
  paramId: string;
  value: string;
  defaultResult?: string;
  originalDefaultResult?: string;
  readOnly: boolean;
  showRemark?: boolean;
  onChange: (val: string) => void;
  onToggleRemark: () => void;
  onDefaultSaved: (newDefault: string) => void;
  onNotify: (msg: string) => void;
}

const MultiLineResultEditor: React.FC<MultiLineEditorProps> = ({
  paramId,
  value,
  defaultResult = '',
  originalDefaultResult = '',
  readOnly,
  showRemark,
  onChange,
  onToggleRemark,
  onDefaultSaved,
  onNotify,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [templates, setTemplates] = useState<Array<{ id: string; title: string; content: string }>>([]);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [savingDefault, setSavingDefault] = useState(false);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (document.activeElement !== el && el.innerHTML !== value && el.innerText !== value) {
      if (/<[a-z][\s\S]*>/i.test(value)) {
        el.innerHTML = DOMPurify.sanitize(value);
      } else {
        el.innerText = value;
      }
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    const hasFormatting = /<(b|strong|i|em|u|ul|ol|li|br|p|div)[\s>]/i.test(html);
    onChange(hasFormatting ? DOMPurify.sanitize(html) : (el.innerText || '').replace(/\n$/, ''));
  };

  const handleLoadTemplates = async () => {
    try {
      const res = await mastersApi.listParameterTemplates(paramId);
      if (res?.success && Array.isArray(res.data)) {
        setTemplates(res.data);
      }
    } catch {}
  };

  const handleAddTemplate = async () => {
    await handleLoadTemplates();
    setTemplatesOpen((prev) => !prev);
  };

  const handleSaveNewTemplate = async () => {
    const content = value.trim();
    if (!content) {
      onNotify('Enter text in the box before saving a template.');
      return;
    }
    const title = window.prompt('Enter template name:');
    if (!title || !title.trim()) return;
    try {
      const res = await mastersApi.createParameterTemplate(paramId, title.trim(), content);
      if (res?.success && res.data) {
        setTemplates((prev) => [res.data, ...prev]);
        onNotify(`Template "${title.trim()}" saved.`);
      }
    } catch {
      onNotify('Failed to save template.');
    }
  };

  const handleSaveAsDefault = async () => {
    if (savingDefault) return;
    setSavingDefault(true);
    try {
      const res = await mastersApi.updateParameterDefaultResult(paramId, value);
      if (res?.success) {
        onDefaultSaved(value);
        onNotify('Saved as default result.');
      } else {
        onNotify('Failed to save default result.');
      }
    } catch {
      onNotify('Failed to save default result.');
    } finally {
      setSavingDefault(false);
    }
  };

  const linkBtnStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    background: 'none',
    border: 'none',
    padding: 0,
    fontSize: '12px',
    fontWeight: 600,
    color: '#2563eb',
    cursor: readOnly ? 'not-allowed' : 'pointer',
    opacity: readOnly ? 0.5 : 1,
  };

  return (
    <div style={{ width: '100%', maxWidth: '560px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
        <div
          style={{
            flex: 1,
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            backgroundColor: readOnly ? '#f8fafc' : '#ffffff',
            overflow: 'hidden',
          }}
        >
          {/* Compact Rich Text Toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 8px',
              borderBottom: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
            }}
          >
            <button
              type="button"
              tabIndex={-1}
              disabled={readOnly}
              onMouseDown={(e) => {
                e.preventDefault();
                if (readOnly) return;
                editorRef.current?.focus();
                document.execCommand('bold');
                emitChange();
              }}
              title="Bold"
              style={{
                width: '26px',
                height: '24px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid transparent',
                borderRadius: '4px',
                background: 'transparent',
                color: '#334155',
                fontWeight: 800,
                fontSize: '13px',
                cursor: readOnly ? 'not-allowed' : 'pointer',
              }}
            >
              B
            </button>
          </div>
          {/* Editable Multi-Line Content */}
          <div
            ref={editorRef}
            contentEditable={!readOnly}
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={emitChange}
            style={{
              minHeight: '72px',
              padding: '8px 10px',
              fontSize: '13px',
              lineHeight: 1.5,
              color: '#0f172a',
              outline: 'none',
              whiteSpace: 'pre-wrap',
            }}
          />
        </div>
        <button
          type="button"
          tabIndex={-1}
          onClick={onToggleRemark}
          style={{
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            backgroundColor: showRemark ? '#e0f2fe' : '#f8fafc',
            color: '#0284c7',
            width: '24px',
            height: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
            marginTop: '4px',
            flexShrink: 0,
          }}
          title="Add Remarks (optional)"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* Action links below Multi-Line box (matches Labsmart) */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '6px' }}>
        <button type="button" tabIndex={-1} disabled={readOnly} onClick={handleAddTemplate} style={linkBtnStyle}>
          <Plus size={13} />
          <span>Add template</span>
        </button>
        <button type="button" tabIndex={-1} disabled={readOnly || savingDefault} onClick={handleSaveAsDefault} style={linkBtnStyle}>
          <Save size={12} />
          <span>{savingDefault ? 'Saving...' : 'Save as default'}</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={readOnly}
          onClick={() => !readOnly && onChange(defaultResult || '')}
          style={linkBtnStyle}
        >
          <RotateCcw size={12} />
          <span>Restore default</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={readOnly}
          onClick={() => !readOnly && onChange(originalDefaultResult || defaultResult || '')}
          style={linkBtnStyle}
        >
          <RotateCcw size={12} />
          <span>Restore original default</span>
        </button>
      </div>

      {templatesOpen && !readOnly && (
        <div
          style={{
            marginTop: '6px',
            padding: '8px 10px',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            backgroundColor: '#f8fafc',
            fontSize: '12px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <strong style={{ color: '#334155' }}>Saved Templates</strong>
            <button
              type="button"
              tabIndex={-1}
              onClick={handleSaveNewTemplate}
              style={{
                border: '1px solid #93c5fd',
                borderRadius: '4px',
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                padding: '2px 8px',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              + Save current as template
            </button>
          </div>
          {templates.length === 0 ? (
            <div style={{ color: '#64748b' }}>No templates saved for this field yet.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    onChange(tpl.content);
                    setTemplatesOpen(false);
                  }}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: '4px',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    padding: '3px 8px',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  {tpl.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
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
        const low = 0;
        const up = 0;
        // A catalog-only row has no server-selected demographic range.
        const ref = '';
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
          groupBy: mp.groupBy || (groupTestName !== mt.name ? mt.name : undefined),
          isSubtest: Boolean(mp.groupBy || groupTestName !== mt.name),
          isOptional: mp.isOptional,
          inputType: isText ? 'text' : 'number',
        };
      });
    }
    const low = 0;
    const up = 0;
    const ref = '';
    const isDoc = mt.testType === 'Document';
    const isText = isQualitativeOrTextTest(mt.name, mt.unit, mt.testType, mt.normalValues?.selectType);
    const defaultDocText = '';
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

  // Catalog-only fallback must never substitute a different panel by substring.
  const matchedPanel = findCatalogPanel(ALL_LABSMART_PANELS, rawName);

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

const getFallbackParamsForCase = (_cId: string, _bNo: string): TestParam[] => {
  return [];
};

export const EnterResultsPage: React.FC<EnterResultsPageProps> = ({
  onBack,
  onViewReport,
  onSelectCase,
  caseId: propCaseId,
}) => {
  // Case Metadata
  const [caseId, setCaseId] = useState<string>(() => propCaseId || localStorage.getItem('labsmart_active_case_id') || '');
  useEffect(() => {
    const target = propCaseId || localStorage.getItem('labsmart_active_case_id') || '';
    if (target && target !== caseId) {
      setCaseId(target);
    }
  }, [propCaseId]);
  const [customInputParamIds, setCustomInputParamIds] = useState<Record<string, boolean>>({});
  const [groupNotes, setGroupNotes] = useState<Record<string, { showNotes?: boolean; notes?: string; showRemarks?: boolean; remarks?: string; showAdvice?: boolean; advice?: string }>>({});
  const [regNo, setRegNo] = useState(() => localStorage.getItem('labsmart_active_bill_number') || '');
  const [dailyCode, setDailyCode] = useState('');
  const [patientName, setPatientName] = useState('Patient');
  const [ageSex, setAgeSex] = useState('Not available');
  const [doctor, setDoctor] = useState('Not available');
  const [patientUhid, setPatientUhid] = useState('');
  const [status, setStatus] = useState<'New' | 'In progress' | 'Final' | 'Signed off'>('In progress');
  const [registeredOn, setRegisteredOn] = useState('Not available');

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
  const [collectedDate, setCollectedDate] = useState('');
  const [collectedTime, setCollectedTime] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [receivedTime, setReceivedTime] = useState('');
  const [reportedDate, setReportedDate] = useState('');
  const [reportedTime, setReportedTime] = useState('');
  const timestampEdits = useRef(new Set<'collectedAt' | 'receivedAt' | 'reportedAt'>());
  const timestampEditVersion = useRef(0);
  const markTimestampEdited = (key: 'collectedAt' | 'receivedAt' | 'reportedAt') => { timestampEdits.current.add(key); timestampEditVersion.current++; };

  // Report layout settings
  const [printCategoriesFromNewPage, setPrintCategoriesFromNewPage] = useState(true);
  const [testPrintSettings, setTestPrintSettings] = useState<Record<string, TestPrintSettings>>({});
  const [pregnancyContext, setPregnancyContext] = useState<'unknown' | 'pregnant' | 'non_pregnant'>('unknown');
  const [contextChanged, setContextChanged] = useState(false);

  const [params, setParams] = useState<TestParam[]>([]);
  const [readyCaseId, setReadyCaseId] = useState('');
  const [worksheetLoadError, setWorksheetLoadError] = useState(false);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const [missingMembers, setMissingMembers] = useState<string[]>([]);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshingMembers, setRefreshingMembers] = useState(false);

  // Clinical Notes & Remarks (HTML rich text)
  const [moreDetails, setMoreDetails] = useState('');
  const [testInterpretations, setTestInterpretations] = useState<Record<string, string>>({});
  const [showTestInterpretation, setShowTestInterpretation] = useState<Record<string, boolean>>({});
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [interpretationTemplates, setInterpretationTemplates] = useState<any[]>(ALL_INTERPRETATION_LIBRARY);
  const [isLoadingInterpretations, setIsLoadingInterpretations] = useState(false);

  useEffect(() => {
    const safeDetails = DOMPurify.sanitize(moreDetails || '');
    if (editorRef.current && editorRef.current.innerHTML !== safeDetails) {
      editorRef.current.innerHTML = safeDetails;
    }
  }, [moreDetails]);


  // Load live case metadata and parameters from backend
  useEffect(() => {
    if (!caseId) return;
    let active = true;
    setWorksheetLoadError(false);
    setPatientUhid('');
    setAgeSex('Not available');
    setPatientName('Patient');
    setDoctor('Not available');
    setRegisteredOn('Not available');
    setStatus('In progress');
    timestampEdits.current.clear();
    setCollectedDate(''); setCollectedTime(''); setReceivedDate(''); setReceivedTime(''); setReportedDate(''); setReportedTime('');
    const paramsAtLoadStart = paramsRef.current;
    const setLoadedParams = (loaded: TestParam[]) => {
      if (active) setParams(current => current === paramsAtLoadStart ? loaded : current);
    };
    try {
      const savedLayoutSettings = localStorage.getItem(`labsmart_report_layout_${caseId}`);
      if (savedLayoutSettings) setTestPrintSettings(JSON.parse(savedLayoutSettings));
      const savedCategorySetting = localStorage.getItem(`labsmart_report_category_layout_${caseId}`);
      if (savedCategorySetting !== null) setPrintCategoriesFromNewPage(savedCategorySetting === 'true');
    } catch (err) {
      console.error('Failed to restore report layout settings:', err);
    }
    const loadCaseParams = async () => {
      try {
        const res = await pathologyApi.getParams(caseId);
        if (!active) return;
        if (res.success && res.data) {
          const caseObj = res.data.case || res.data.caseInfo;
          const patientObj = res.data.patient || caseObj?.patient;
          const doctorObj = res.data.doctor || caseObj?.doctor;
          const tests = res.data.tests;
          setMissingMembers(Array.isArray(tests) ? tests.flatMap((t: any) => (t.missingMembers || []).map((name: string) => `${t.testName}: ${name}`)) : []);
          const interpretation = res.data.interpretation ?? caseObj?.interpretation;
          const remotePrintSettings = res.data.printSettings || caseObj?.printSettings;
          setPregnancyContext(remotePrintSettings?.pregnancyContext === 'pregnant' || remotePrintSettings?.pregnancyContext === 'non_pregnant' ? remotePrintSettings.pregnancyContext : 'unknown');
          setContextChanged(false);
          if (remotePrintSettings) {
            if (typeof remotePrintSettings.printCategoriesFromNewPage === 'boolean') {
              setPrintCategoriesFromNewPage(remotePrintSettings.printCategoriesFromNewPage);
              localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(remotePrintSettings.printCategoriesFromNewPage));
            }
            if (remotePrintSettings.tests && typeof remotePrintSettings.tests === 'object') {
              setTestPrintSettings(remotePrintSettings.tests);
              localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(remotePrintSettings.tests));
            }
            if (remotePrintSettings.groupNotes && typeof remotePrintSettings.groupNotes === 'object') {
              setGroupNotes(remotePrintSettings.groupNotes);
              localStorage.setItem(`labsmart_report_group_notes_${caseId}`, JSON.stringify(remotePrintSettings.groupNotes));
            }
          }

          if (caseObj) {
            setPatientUhid(caseObj.uhid || patientObj?.uhid || '');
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
            }
            const loadTimestamp = (key: 'collectedAt' | 'receivedAt' | 'reportedAt', setDate: (value: string) => void, setTime: (value: string) => void) => {
              if (timestampEdits.current.has(key)) return;
              const d = caseObj[key] ? new Date(caseObj[key]) : null;
              if (!d || Number.isNaN(d.getTime())) { setDate(''); setTime(''); return; }
              setDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
              setTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
            };
            loadTimestamp('collectedAt', setCollectedDate, setCollectedTime);
            loadTimestamp('receivedAt', setReceivedDate, setReceivedTime);
            loadTimestamp('reportedAt', setReportedDate, setReportedTime);
          }

          if (patientObj) {
            if (patientObj.fullName) setPatientName(patientObj.fullName);
            if (patientObj.age != null) {
              setAgeSex(`${formatPatientAge(patientObj)} / ${patientObj.gender?.charAt(0) || '—'}`);
            } else if (patientObj.ageYears != null) {
              setAgeSex(`${patientObj.ageYears} YRS / ${patientObj.gender?.charAt(0) || '—'}`);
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
                  const low = p.matchedRange?.lowerBound ?? 0;
                  const up = p.matchedRange?.upperBound ?? 0;
                  const ref = p.displayRange || p.referenceInterval || 'Not specified';
                  const inputType = String(p.inputType || '').toLowerCase();
                  const isMultiLine = /multi\s*line|multiline|paragraph/i.test(inputType);
                  const isText = p.selectType === 'text' || isMultiLine || ['text', 'string'].includes(inputType) || ['U_QTY', 'U_COL', 'U_TRAN', 'U_LEUK', 'U_BLD', 'U_PROT', 'U_SUG', 'U_KET'].includes(p.code?.toUpperCase());

                  allParams.push({
                    id: p.id,
                    snapshotParameter: Boolean(p.snapshotParameter),
                    testId: t.testId || t.id,
                    testName: t.testName || t.name,
                    department: t.department || 'Haematology',
                    code: p.code,
                    name: p.name,
                    value: p.value !== undefined && p.value !== null ? String(p.value) : p.currentValue || p.defaultValue || '',
                    defaultResult: p.defaultResult || '',
                    originalDefaultResult: p.defaultResult || '',
                    isMultiLine,
                    unit: p.unit || '',
                    unitConflict: p.unitConflict || null,
                    reference: ref,
                    displayRange: ref,
                    lower: low,
                    upper: up,
                    hasMatchedRange: Boolean(p.matchedRange) && p.selectType !== 'text' && !p.matchedRange?.referenceOnly,
                    lowerOperator: p.matchedRange?.lowerOperator, upperOperator: p.matchedRange?.upperOperator,
                    isCalculated: p.isCalculated,
                    formula: p.formula || null,
                    isOptional: p.isOptional,
                    isIncluded: p.isIncluded !== false,
                    isSubtest: Boolean(p.groupBy || p.isSubtest),
                    groupBy: p.groupBy || '',
                    remark: p.remark || '',
                    showRemark: Boolean(p.remark),
                    inputType: isText ? 'text' : 'number',
                  });
                });
              } else {
                allParams.push(...resolveCatalogParamsForItem(t));
              }
            });
            if (allParams.length > 0) {
              setLoadedParams(allParams);
            } else {
              setLoadedParams(getFallbackParamsForCase(caseId, regNo));
            }
          } else {
            setLoadedParams(getFallbackParamsForCase(caseId, regNo));
          }
          const interpText = typeof interpretation === 'string' ? interpretation : interpretation?.text;
          setMoreDetails(typeof interpText === 'string' ? interpText : '');
          if (remotePrintSettings?.testInterpretations && typeof remotePrintSettings.testInterpretations === 'object') {
            setTestInterpretations(remotePrintSettings.testInterpretations);
          } else {
            const normLib = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            const initMap: Record<string, string> = {};
            if (Array.isArray(tests)) {
              tests.forEach((t: any) => {
                const key = String(t.testId || t.id || t.testCode || '');
                if (!key) return;
                if (typeof t.defaultInterpretation === 'string' && t.defaultInterpretation.trim()) {
                  initMap[key] = t.defaultInterpretation.trim();
                } else {
                  const tNorm = normLib(String(t.testName || t.name || ''));
                  const libMatch = ALL_INTERPRETATION_LIBRARY.find((item) => normLib(item.name || '') === tNorm);
                  const html = libMatch?.htmlContent || libMatch?.rawText || '';
                  if (html.trim()) initMap[key] = html.trim();
                }
              });
              if (Object.keys(initMap).length === 0 && typeof interpText === 'string' && interpText.trim() && tests[0]) {
                const firstKey = String(tests[0].testId || tests[0].id || tests[0].testCode || '');
                if (firstKey) initMap[firstKey] = interpText.trim();
              }
            }
            setTestInterpretations(initMap);
          }
          setReadyCaseId(caseId);
        } else {
          setWorksheetLoadError(true);
          setLoadedParams(getFallbackParamsForCase(caseId, regNo));
        }

      } catch (err) {
        if (!active) return;
        setWorksheetLoadError(true);
        console.error('Failed to load parameters from backend:', err);
        try {
          const cRes = await casesApi.getCaseById(caseId);
          if (!active) return;
          const c = cRes?.data;
          if (c) {
            if (c.billNumber) setRegNo(c.billNumber);
            if (c.dailyCode) setDailyCode(c.dailyCode);
            if (c.patient?.fullName) setPatientName(`${c.patient.prefix || ''} ${c.patient.fullName}`.trim());
            if (c.patient) setAgeSex(`${formatPatientAge(c.patient)} / ${c.patient.gender?.charAt(0) || '—'}`);
            if (c.doctor?.name) setDoctor(c.doctor.name);
            if (Array.isArray(c.items) && c.items.length > 0) {
              const resolved = c.items.flatMap((it: any) => resolveCatalogParamsForItem(it));
              setLoadedParams(resolved);
              return;
            }
          }
        } catch {
          // ignore
        }
        setLoadedParams(getFallbackParamsForCase(caseId, regNo));
      }
    };

    loadCaseParams();
    return () => { active = false; };
  }, [caseId, refreshVersion]);

  // Left Sidebar Drawer State
  const [leftTab, setLeftTab] = useState<'patient' | 'doctor' | 'history' | 'audit' | null>(null);
  const [caseContext, setCaseContext] = useState<{ priorReports: Array<{ id: string; billNumber: string; createdAt: string; items: Array<{ testName: string }> }>; activities: Array<{ id: string; action: string; timestamp: string; actorName: string }> } | null>(null);
  const [contextLoadState, setContextLoadState] = useState<'loading' | 'loaded' | 'error'>('loading');
  useEffect(() => {
    if (!caseId || (leftTab !== 'history' && leftTab !== 'audit')) return;
    let active = true;
    setCaseContext(null); setContextLoadState('loading');
    pathologyApi.getCaseContext(caseId).then(result => {
      if (!active) return;
      if (!result.success || !result.data) { setContextLoadState('error'); return; }
      setCaseContext(result.data); setContextLoadState('loaded');
    }).catch(() => { if (active) setContextLoadState('error'); });
    return () => { active = false; };
  }, [caseId, leftTab, status]);

  // Modals
  const [isSignOffConfirmOpen, setIsSignOffConfirmOpen] = useState(false);
  const [reorderTargetId, setReorderTargetId] = useState<string | null>(null);
  const [reorderedTests, setReorderedTests] = useState<Record<string, boolean>>({});
  useEffect(() => { setReorderedTests({}); setReorderTargetId(null); }, [caseId]);
  const [normalTarget, setNormalTarget] = useState<TestParam | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const evaluateFormulaSafely = (formula: string, context: Record<string, number>): string | null => {
    if (!/^[a-zA-Z0-9_+\-*/().\s]+$/.test(formula)) return null;
    const tokens = formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
    let expr = formula;
    for (const token of tokens) {
      const val = context[token];
      if (val === undefined || Number.isNaN(val)) return null;
      expr = expr.replace(new RegExp(`\\b${token}\\b`, 'g'), String(val));
    }
    try {
      // eslint-disable-next-line no-new-func
      const res = new Function(`return (${expr});`)();
      if (typeof res === 'number' && Number.isFinite(res)) {
        return String(Math.round(res * 100) / 100);
      }
      return null;
    } catch {
      return null;
    }
  };

  const recomputeFormulaValues = (rows: TestParam[]): TestParam[] => {
    const presentCodes = new Set(rows.map((r) => r.code).filter(Boolean));
    let next = rows;
    for (let pass = 0; pass < 4; pass++) {
      const ctx: Record<string, number> = {};
      for (const r of next) {
        if (!r.code) continue;
        const parsed = parseFloat(String(r.value ?? '').replace(/,/g, '').trim());
        if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
          ctx[r.code] = parsed;
        }
      }
      let changed = false;
      next = next.map((p) => {
        if (!p.isCalculated || !p.formula) return p;
        const deps = p.formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
        if (deps.length === 0 || !deps.every((d) => presentCodes.has(d))) return p;
        const computed = evaluateFormulaSafely(p.formula, ctx) ?? '';
        if (computed !== p.value) {
          changed = true;
          return { ...p, value: computed };
        }
        return p;
      });
      if (!changed) break;
    }
    return next;
  };

  const handleParamChange = (id: string, newVal: string) => {
    setParams((prev) =>
      recomputeFormulaValues(
        prev.map((p) => (p.id === id ? { ...p, value: newVal, unitConfirmed: false } : p))
      )
    );
  };

  // The server evaluates configured formulas on save; name-based guesses can
  // otherwise overwrite measured values or use the wrong nested parameter.
  const handleParamBlur = (_id: string) => {};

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

  // A named nested section moves as one block; individual children can be
  // reordered within that block without losing their parent heading.
  const reorderBlocks = (items: TestParam[]) => items.reduce<TestParam[][]>((blocks, item) => {
    const last = blocks[blocks.length - 1];
    if (item.groupBy && last?.[0].groupBy === item.groupBy) last.push(item);
    else blocks.push([item]);
    return blocks;
  }, []);
  const updateParameterOrder = (testId: string, ordered: TestParam[]) => {
    setParams(previous => {
      let index = 0;
      return previous.map(item => item.testId === testId ? ordered[index++] : item);
    });
    setReorderedTests(previous => ({ ...previous, [testId]: true }));
  };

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
      const numVal = parseClinicalNumber(valStr);
      let flag = '';
      if (numVal !== null && (p.hasMatchedRange ?? (p.lower > 0 || p.upper > 0))) {
        if (p.lowerOperator !== 'none' && (numVal < p.lower || (p.lowerOperator === 'gt' && numVal === p.lower))) flag = 'L';
        else if (p.upperOperator !== 'none' && (numVal > p.upper || (p.upperOperator === 'lt' && numVal === p.upper))) flag = 'H';
      }
      return {
        parameterId: p.id,
        code: p.code || p.name,
        name: p.name,
        value: p.value ?? '',
        unit: p.unit || '',
        unitConfirmed: p.unitConfirmed === true,
        referenceInterval: p.reference || p.displayRange || '',
        flag,
        testId: p.testId,
        testName: p.testName,
        isIncluded: p.isIncluded !== false,
        isSubtest: Boolean(p.isSubtest),
        isCalculated: Boolean(p.isCalculated),
        remark: p.remark || '',
        groupBy: p.groupBy || '',
      };
    });
    const combinedInterpretation = testGroups
      .filter((group) => !testPrintSettings[group.id]?.skipInterpretation)
      .map((group) => testInterpretations[group.id] || '')
      .filter((html) => html.replace(/<[^>]*>/g, '').trim().length > 0)
      .join('<br/>');
    const printSettingsPayload = {
      printCategoriesFromNewPage,
      tests: testPrintSettings,
      groupNotes,
      testInterpretations,
      pregnancyContext,
      ...(Object.keys(reorderedTests).length ? { parameterOrder: Object.fromEntries(testGroups.filter(group => reorderedTests[group.id]).map(group => [group.id, group.parameters.map(p => p.id)])) } : {}),
    };
    return { serializedParams, printSettingsPayload, combinedInterpretation };
  };

  const applySavedResults = (saved: any, submitted: Array<{ parameterId: string; value: unknown }>) => {
    if (!Array.isArray(saved?.data?.parameters)) return;
    setParams(current => {
      const unchanged = current.every(p => {
        const sent = submitted.find(item => item.parameterId === p.id);
        return sent && String(sent.value ?? '') === String(p.value ?? '');
      });
      if (!unchanged) return current;
      return current.map(p => {
        const result = saved.data.parameters.find((item: any) => item.parameterId === p.id);
        if (!result) return p;
        return { ...p, value: p.isCalculated && p.formula ? String(result.value ?? '') : p.value, reference: result.referenceInterval || p.reference, displayRange: result.referenceInterval || p.displayRange, unitConflict: null, unitConfirmed: false };
      });
    });
  };

  const saveDraftWithTimestamps = async (serializedParams: any[], printSettingsPayload: any, combinedInterpretation: string) => {
    const version = timestampEditVersion.current;
    const fields = {
      collectedAt: [collectedDate, collectedTime], receivedAt: [receivedDate, receivedTime], reportedAt: [reportedDate, reportedTime],
    } as const;
    const timestamps: Record<string, string | null> = {};
    for (const key of timestampEdits.current) {
      const [date, time] = fields[key];
      if (!date && !time) { timestamps[key] = null; continue; }
      if (!date || !time) throw new Error(`Enter both date and time for ${key.replace('At', '')}, or clear both.`);
      const parsed = new Date(`${date}T${time}:00`);
      if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid ${key.replace('At', '')} date or time.`);
      timestamps[key] = parsed.toISOString();
    }
    const saved = await pathologyApi.saveDraft(caseId, serializedParams, combinedInterpretation, printSettingsPayload, Object.keys(timestamps).length ? timestamps : undefined);
    if (saved.success && version === timestampEditVersion.current) timestampEdits.current.clear();
    return saved;
  };

  const handleSaveOnly = async () => {
    setIsSavingDraft(true);
    if (caseId) {
      try {
        const { serializedParams, printSettingsPayload, combinedInterpretation } = buildSavePayload();
        localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(testPrintSettings));
        localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(printCategoriesFromNewPage));
        const saved = await saveDraftWithTimestamps(serializedParams, printSettingsPayload, combinedInterpretation);
        if (!saved.success) throw new Error(saved.message || 'Save failed');
        applySavedResults(saved, serializedParams);
        setStatus('In progress');
        showToast('Draft results saved to database.');
        if (contextChanged) window.location.reload();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save draft results. Please try again.');
      } finally {
        setIsSavingDraft(false);
      }
    } else {
      setIsSavingDraft(false);
      showToast('Cannot save results without a case.');
    }
  };

  const [isMarkingFinal, setIsMarkingFinal] = useState(false);
  const [isSigningOff, setIsSigningOff] = useState(false);

  const handleMarkFinal = async () => {
    if (!caseId) { showToast('Cannot mark final without a case.'); return; }
    if (isMarkingFinal || isSavingDraft || isSigningOff) return;
    setIsMarkingFinal(true);
    try {
      const { serializedParams, printSettingsPayload, combinedInterpretation } = buildSavePayload();
      const saved = await saveDraftWithTimestamps(serializedParams, printSettingsPayload, combinedInterpretation);
      if (!saved.success) throw new Error(saved.message || 'Save failed');
      applySavedResults(saved, serializedParams);
      const finalized = await pathologyApi.markFinal(caseId);
      if (!finalized.success) throw new Error(finalized.message || 'Finalization failed');
      setStatus('Final');
      showToast('Report marked as final.');
      if (contextChanged) window.location.reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not mark the report final. Please try again.');
    } finally {
      setIsMarkingFinal(false);
    }
  };

  const handleConfirmSignOff = async () => {
    if (!caseId) {
      showToast('Cannot sign off without a case.');
      return;
    }
    if (isSigningOff || isMarkingFinal || isSavingDraft) return;
    setIsSignOffConfirmOpen(false);
    setIsSigningOff(true);
    try {
      const { serializedParams, printSettingsPayload, combinedInterpretation } = buildSavePayload();
      const saved = await saveDraftWithTimestamps(serializedParams, printSettingsPayload, combinedInterpretation);
      if (!saved.success) throw new Error(saved.message || 'Save failed');
      const signed = await pathologyApi.signoff(caseId, combinedInterpretation);
      if (!signed.success) throw new Error(signed.message || 'Sign-off failed');
      setStatus('Signed off');
      showToast('Report signed off.');
      setTimeout(() => {
        setIsSigningOff(false);
        onViewReport();
      }, 700);
    } catch (err) {
      setIsSigningOff(false);
      showToast(err instanceof Error ? err.message : 'Could not sign off the report. Please try again.');
    }
  };

  const [navigating, setNavigating] = useState(false);
  const navigateAdjacent = async (direction: 'newer' | 'older') => {
    if (!caseId || navigating || readyCaseId !== caseId) return;
    setNavigating(true);
    try {
      const adjacent = await pathologyApi.getAdjacentCases(caseId);
      if (!adjacent.success) throw new Error(adjacent.message || 'Could not find adjacent report');
      const next = adjacent.data?.[direction];
      if (!next) { showToast(`No ${direction} report is available.`); return; }
      if (status !== 'Signed off') {
        const { serializedParams, printSettingsPayload, combinedInterpretation } = buildSavePayload();
        const saved = await saveDraftWithTimestamps(serializedParams, printSettingsPayload, combinedInterpretation);
        if (!saved.success) throw new Error(saved.message || 'Could not save the current report');
      }
      localStorage.setItem('labsmart_active_case_id', next.id);
      localStorage.setItem('labsmart_active_bill_number', next.billNumber || '');
      setParams([]); setMoreDetails(''); setTestInterpretations({}); setShowTestInterpretation({}); setTestPrintSettings({}); setGroupNotes({}); setRegNo(next.billNumber || '');
      setCaseId(next.id);
      onSelectCase?.(next.id);
    } catch (error) { showToast(error instanceof Error ? error.message : 'Could not change report.'); }
    finally { setNavigating(false); }
  };

  return (
    <>
    {caseId && readyCaseId !== caseId && <div role="status" style={{ padding: 12 }}>{worksheetLoadError ? 'The results worksheet could not be loaded. Reload before editing or navigating.' : 'Loading results worksheet…'}</div>}
    {missingMembers.length > 0 && status !== 'Signed off' && <div role="alert" style={{ padding: 12, background: '#fff7ed', color: '#9a3412' }}>These billed members have no configured parameters: {missingMembers.join(', ')}. Configure them in the test master, then refresh this bill.{' '}
      <button type="button" disabled={refreshingMembers || !caseId} onClick={async () => {
        const originalParams = paramsRef.current;
        setRefreshingMembers(true);
        try {
          const { serializedParams, printSettingsPayload, combinedInterpretation } = buildSavePayload();
          const saved = await saveDraftWithTimestamps(serializedParams, printSettingsPayload, combinedInterpretation);
          if (!saved.success) throw new Error(saved.message || 'Could not save results');
          const refreshed = await pathologyApi.refreshMissingMembers(caseId);
          if (!refreshed.success) throw new Error(refreshed.message || 'Could not refresh members');
          if (paramsRef.current === originalParams) { setRefreshVersion(v => v + 1); setStatus('In progress'); }
          else showToast('Members refreshed. Save your current changes, then reopen this report to load them.');
        } catch (error) { showToast(error instanceof Error ? error.message : 'Could not refresh members'); }
        finally { setRefreshingMembers(false); }
      }}>{refreshingMembers ? 'Refreshing…' : 'Refresh members'}</button></div>}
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
                {ageSex.split('/').pop()?.trim() || 'Unknown'}
              </span>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              Status: <span style={{ fontWeight: 600, color: '#16a34a' }}>{status}</span>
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
              disabled={navigating || !caseId || readyCaseId !== caseId}
              onClick={() => navigateAdjacent('newer')}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="btn-icon"
              title="Next report"
              disabled={navigating || !caseId || readyCaseId !== caseId}
              onClick={() => navigateAdjacent('older')}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={readyCaseId !== caseId}
            onClick={async () => {
              if (caseId && status !== 'Signed off') {
                localStorage.setItem(`labsmart_report_layout_${caseId}`, JSON.stringify(testPrintSettings));
                localStorage.setItem(`labsmart_report_category_layout_${caseId}`, String(printCategoriesFromNewPage));
                try {
                  const { serializedParams, printSettingsPayload, combinedInterpretation } = buildSavePayload();
                  const saved = await saveDraftWithTimestamps(serializedParams, printSettingsPayload, combinedInterpretation);
                  if (!saved.success) throw new Error(saved.message || 'Save failed');
                } catch {
                  showToast('Could not save results. Please try again before viewing the report.');
                  return;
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
                  <div style={{ color: '#64748b' }}>UHID: {patientUhid || 'Not available'}</div>
                </div>
              )}
              {leftTab === 'doctor' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>{doctor}</div>
                </div>
              )}
              {leftTab === 'history' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>Prior Reports</div>
                  {contextLoadState === 'loading' && <div>Loading prior reports…</div>}
                  {contextLoadState === 'error' && <div role="alert">Could not load prior reports.</div>}
                  {contextLoadState === 'loaded' && !caseContext?.priorReports.length && <div style={{ color: '#64748b' }}>No prior signed reports found.</div>}
                  {caseContext?.priorReports.map(report => <div key={report.id} style={{ color: '#64748b', marginBottom: 6 }}>{new Date(report.createdAt).toLocaleDateString()} · {report.billNumber}<br />{report.items.map(item => item.testName).join(', ') || 'No investigations recorded'}</div>)}
                  {(caseContext?.priorReports.length || 0) >= 20 && <div>Showing the latest 20 prior reports.</div>}
                </div>
              )}
              {leftTab === 'audit' && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '6px' }}>Report activities</div>
                  {contextLoadState === 'loading' && <div>Loading activities…</div>}
                  {contextLoadState === 'error' && <div role="alert">Could not load report activities.</div>}
                  {contextLoadState === 'loaded' && !caseContext?.activities.length && <div style={{ color: '#64748b' }}>No recorded report activities found.</div>}
                  {caseContext?.activities.map(activity => <div key={activity.id} style={{ color: '#64748b', marginBottom: 6 }}>{new Date(activity.timestamp).toLocaleString()} · {activity.action.replaceAll('_', ' ').toLowerCase()} · {activity.actorName}</div>)}
                  {(caseContext?.activities.length || 0) >= 100 && <div>Showing the latest 100 activities.</div>}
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
              <label>
                Pregnancy context: {' '}
                <select aria-label="Pregnancy context" value={pregnancyContext} disabled={status === 'Signed off'} onChange={event => {
                  setPregnancyContext(event.target.value as 'unknown' | 'pregnant' | 'non_pregnant');
                  setContextChanged(true);
                  setParams(previous => previous.map(p => ({ ...p, reference: '', displayRange: '', hasMatchedRange: false })));
                }}>
                  <option value="unknown">Unknown</option>
                  <option value="pregnant">Pregnant</option>
                  <option value="non_pregnant">Non-pregnant</option>
                </select>
                {contextChanged && <span> Save to refresh reference ranges.</span>}
              </label>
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
                    aria-label="Collection date"
                    className="input-control"
                    value={collectedDate}
                    disabled={status === 'Signed off'}
                    onChange={(e) => { markTimestampEdited('collectedAt'); setCollectedDate(e.target.value); }}
                    style={{ height: '30px', fontSize: '12px' }}
                  />
                  <input
                    type="time"
                    aria-label="Collection time"
                    className="input-control"
                    value={collectedTime}
                    disabled={status === 'Signed off'}
                    onChange={(e) => { markTimestampEdited('collectedAt'); setCollectedTime(e.target.value); }}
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
                    aria-label="Received date"
                    className="input-control"
                    value={receivedDate}
                    disabled={status === 'Signed off'}
                    onChange={(e) => { markTimestampEdited('receivedAt'); setReceivedDate(e.target.value); }}
                    style={{ height: '30px', fontSize: '12px' }}
                  />
                  <input
                    type="time"
                    aria-label="Received time"
                    className="input-control"
                    value={receivedTime}
                    disabled={status === 'Signed off'}
                    onChange={(e) => { markTimestampEdited('receivedAt'); setReceivedTime(e.target.value); }}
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
                    aria-label="Reported date"
                    className="input-control"
                    value={reportedDate}
                    disabled={status === 'Signed off'}
                    onChange={(e) => { markTimestampEdited('reportedAt'); setReportedDate(e.target.value); }}
                    style={{ height: '30px', fontSize: '12px' }}
                  />
                  <input
                    type="time"
                    aria-label="Reported time"
                    className="input-control"
                    value={reportedTime}
                    disabled={status === 'Signed off'}
                    onChange={(e) => { markTimestampEdited('reportedAt'); setReportedTime(e.target.value); }}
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
                      disabled={status === 'Signed off' || group.parameters.length < 2}
                      onClick={() => setReorderTargetId(group.id)}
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
                        const numVal = parseClinicalNumber(valTrimmed);
                        let flag = '';
                        let isOutOfRange = false;
                        if (numVal !== null && (p.hasMatchedRange ?? (p.lower > 0 || p.upper > 0))) {
                          if (p.lowerOperator !== 'none' && (numVal < p.lower || (p.lowerOperator === 'gt' && numVal === p.lower))) { flag = 'L'; isOutOfRange = true; }
                          else if (p.upperOperator !== 'none' && (numVal > p.upper || (p.upperOperator === 'lt' && numVal === p.upper))) { flag = 'H'; isOutOfRange = true; }
                        }
                        const qualOptions = !p.isCalculated && !p.formula && (
                          p.inputType === 'text' ||
                          !p.hasMatchedRange
                        )
                          ? getQualitativeOptionsForParam(p.name, p.testName, p.unit, p.defaultResult)
                          : null;
                        const useCustomInput = Boolean(customInputParamIds[p.id]);
                        const formulaDeps = p.formula ? (p.formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || []) : [];
                        const hasAllFormulaDeps = formulaDeps.length > 0 && formulaDeps.every((d) => params.some((x) => x.code === d));
                        const formulaSpec = p.isCalculated && p.formula && hasAllFormulaDeps ? { label: p.formula } : null;
                        const isCalc = Boolean(formulaSpec);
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
                                    tabIndex={-1}
                                    checked={p.isIncluded !== false}
                                    disabled={status === 'Signed off' || readyCaseId !== caseId}
                                    onChange={(e) => toggleParamIncluded(p.id, e.target.checked)}
                                    style={{ width: '13px', height: '13px', accentColor: '#0284c7', cursor: 'pointer' }}
                                  />
                                  <span style={{ fontWeight: 700, color: '#1e293b', fontSize: '13px' }}>{p.name} (Document Report)</span>
                                </div>
                                <textarea
                                  className="input-control"
                                  readOnly={status === 'Signed off' || readyCaseId !== caseId}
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
                                  tabIndex={-1}
                                  checked={p.isIncluded !== false}
                                  disabled={status === 'Signed off' || readyCaseId !== caseId}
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
                                    color: flag === 'L' ? '#2563eb' : '#dc2626',
                                    backgroundColor: flag === 'L' ? '#dbeafe' : '#fee2e2',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                  }}
                                >
                                  {flag}
                                </span>
                              )}
                            </td>

                            {/* Value Input + MultiLine Rich Editor + Qualitative Dropdown + Formula Badge + Plus button */}
                            <td>
                              {p.isMultiLine ? (
                                <MultiLineResultEditor
                                  paramId={p.id}
                                  value={p.value}
                                  defaultResult={p.defaultResult}
                                  originalDefaultResult={p.originalDefaultResult}
                                  readOnly={status === 'Signed off' || readyCaseId !== caseId}
                                  showRemark={p.showRemark}
                                  onChange={(val) => handleParamChange(p.id, val)}
                                  onToggleRemark={() => setParams((prev) => prev.map((item) => item.id === p.id ? { ...item, showRemark: !item.showRemark } : item))}
                                  onDefaultSaved={(newDefault) => setParams((prev) => prev.map((item) => item.id === p.id ? { ...item, defaultResult: newDefault } : item))}
                                  onNotify={(msg) => showToast(msg)}
                                />
                              ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {formulaSpec && (
                                  <span
                                    title={`Auto-calculated formula: ${formulaSpec.label}`}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '20px',
                                      height: '20px',
                                      borderRadius: '4px',
                                      border: '1px solid #cbd5e1',
                                      backgroundColor: '#f8fafc',
                                      color: '#475569',
                                      fontSize: '12px',
                                      fontWeight: 700,
                                      fontStyle: 'italic',
                                      fontFamily: 'Georgia, serif',
                                      cursor: 'help',
                                      flexShrink: 0,
                                    }}
                                  >
                                    f
                                  </span>
                                )}
                                {qualOptions && !useCustomInput ? (
                                  <QualitativeDropdown
                                    paramId={p.id}
                                    value={p.value || ''}
                                    defaultOptions={qualOptions}
                                    disabled={status === 'Signed off' || readyCaseId !== caseId}
                                    onChange={(val) => handleParamChange(p.id, val)}
                                    onNotify={(msg) => showToast(msg)}
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={p.value}
                                    tabIndex={isCalc ? -1 : undefined}
                                    readOnly={isCalc || status === 'Signed off' || readyCaseId !== caseId}
                                    placeholder={isCalc ? 'Auto' : p.inputType === 'text' ? 'Enter finding...' : '0.00'}
                                    onChange={(e) => handleParamChange(p.id, e.target.value)}
                                    onBlur={() => handleParamBlur(p.id)}
                                    className="input-control"
                                    style={{
                                      width: p.inputType === 'text' ? '160px' : '90px',
                                      height: '30px',
                                      fontSize: '13px',
                                      fontWeight: isOutOfRange ? 700 : 500,
                                      color: isOutOfRange ? (flag === 'L' ? '#2563eb' : '#dc2626') : '#0f172a',
                                      borderColor: isOutOfRange ? (flag === 'L' ? '#60a5fa' : '#f87171') : isCalc ? '#f59e0b' : '#cbd5e1',
                                      backgroundColor: isOutOfRange ? (flag === 'L' ? '#eff6ff' : '#fef2f2') : isCalc ? '#fffbeb' : '#ffffff',
                                    }}
                                  />
                                )}
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onClick={() => setParams((prev) => prev.map((item) => item.id === p.id ? { ...item, showRemark: !item.showRemark } : item))}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '4px',
                                    backgroundColor: p.showRemark ? '#e0f2fe' : '#f8fafc',
                                    color: '#0284c7',
                                    width: '24px',
                                    height: '24px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    padding: 0,
                                  }}
                                  title="Add Remarks (optional)"
                                >
                                  <Plus size={13} />
                                </button>
                              </div>
                              )}
                              {magnitudeWarning && (
                                <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '3px', fontWeight: 500 }}>
                                  {magnitudeWarning}
                                </div>
                              )}
                              {p.unitConflict && (
                                <div style={{ fontSize: '11px', color: '#9a3412', marginTop: '5px' }}>
                                  Saved value used {p.unitConflict.savedUnit || 'an unspecified unit'}; the current unit is {p.unitConflict.currentUnit || 'unspecified'}. Verify or clear the value before saving.
                                  <label style={{ display: 'block', marginTop: '3px' }}>
                                    <input type="checkbox" checked={p.unitConfirmed === true} onChange={event => setParams(prev => prev.map(item => item.id === p.id ? { ...item, unitConfirmed: event.target.checked } : item))} />{' '}
                                    I verified this value in the current unit
                                  </label>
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
                                  tabIndex={-1}
                                  className="btn-icon"
                                  title={status === 'Signed off' ? 'Signed reports cannot be edited' : 'Edit reference range'}
                                  disabled={status === 'Signed off'}
                                  onClick={() => setNormalTarget(p)}
                                >
                                  <Edit2 size={12} color="#94a3b8" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          )}
                          {(p.showRemark || p.remark) && !p.isDocument && (
                            <tr style={{ backgroundColor: '#fafafa' }}>
                              <td style={{ paddingLeft: p.isSubtest ? '38px' : '28px', verticalAlign: 'top', paddingTop: '8px' }}>
                                <span style={{ fontSize: '12px', fontWeight: 700, fontStyle: 'italic', color: '#334155' }}>
                                  Remarks (optional):
                                </span>
                              </td>
                              <td colSpan={4} style={{ padding: '6px 10px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <textarea
                                    rows={2}
                                    className="input-control"
                                    value={p.remark || ''}
                                    placeholder={`Enter optional remark for ${p.name}...`}
                                    onChange={(e) => setParams((prev) => prev.map((item) => item.id === p.id ? { ...item, remark: e.target.value, showRemark: true } : item))}
                                    style={{ flex: 1, fontSize: '12px', fontStyle: 'italic', resize: 'vertical' }}
                                  />
                                  <button
                                    type="button"
                                    title="Remove remark"
                                    onClick={() => setParams((prev) => prev.map((item) => item.id === p.id ? { ...item, remark: '', showRemark: false } : item))}
                                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )}
                          {(() => {
                            const isDiffPctGroup =
                              p.unit?.trim() === '%' &&
                              /differential/i.test(p.groupBy || '') &&
                              group.parameters[pIdx + 1]?.groupBy !== p.groupBy;
                            if (!isDiffPctGroup) return null;
                            const dlcRows = group.parameters.filter(
                              (x) => x.unit?.trim() === '%' && x.groupBy === p.groupBy
                            );
                            const anyFilled = dlcRows.some((x) => String(x.value || '').trim() !== '');
                            if (!anyFilled) return null;
                            const allFilled = dlcRows.every((x) => String(x.value || '').trim() !== '');
                            const total = Math.round(
                              dlcRows.reduce((s, x) => {
                                const n = parseFloat(String(x.value || '').replace(/,/g, ''));
                                return s + (Number.isFinite(n) ? n : 0);
                              }, 0) * 100
                            ) / 100;
                            const isOk = Math.abs(total - 100) < 0.01;
                            return (
                              <tr>
                                <td colSpan={2} />
                                <td colSpan={3} style={{ padding: '4px 10px 8px', fontSize: '12px', fontWeight: 600, color: isOk ? '#15803d' : allFilled ? '#dc2626' : '#334155' }}>
                                  Total: {total}
                                  {allFilled && !isOk ? ' (Should equal 100)' : ''}
                                </td>
                              </tr>
                            );
                          })()}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Per-Test Interpretation Section (belongs to this specific test only) */}
                  <div style={{ marginTop: '10px', marginBottom: '18px' }}>
                    {!printSettings.skipInterpretation && !(showTestInterpretation[group.id] || Boolean((testInterpretations[group.id] || '').replace(/<[^>]*>/g, '').trim())) && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: '12px', padding: '4px 10px' }}
                        onClick={() => setShowTestInterpretation((prev) => ({ ...prev, [group.id]: true }))}
                      >
                        + Add interpretation ({group.name})
                      </button>
                    )}
                    {!printSettings.skipInterpretation && (showTestInterpretation[group.id] || Boolean((testInterpretations[group.id] || '').replace(/<[^>]*>/g, '').trim())) && (
                      <div
                        style={{
                          marginTop: '6px',
                          padding: '12px',
                          backgroundColor: '#f8fafc',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                          <strong style={{ fontSize: '13px', color: '#0f172a' }}>
                            Interpretation — {group.name}
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <select
                              aria-label={`Clinical interpretation library for ${group.name}`}
                              defaultValue=""
                              disabled={isLoadingInterpretations || status === 'Signed off' || readyCaseId !== caseId}
                              onFocus={() => { if (interpretationTemplates.length === ALL_INTERPRETATION_LIBRARY.length) loadBackendInterpretations(); }}
                              onChange={(event) => {
                                const template = interpretationTemplates.find((item) => item.id === event.target.value);
                                if (template) {
                                  const html = template.htmlContent || template.content || template.text || template.interpretation || '';
                                  setTestInterpretations((prev) => ({ ...prev, [group.id]: html }));
                                  showToast(`Applied ${template.title || template.name || 'clinical interpretation'} to ${group.name}.`);
                                }
                              }}
                              className="select-control"
                              style={{ maxWidth: '240px', fontSize: '12px', height: '28px' }}
                            >
                              <option value="">{isLoadingInterpretations ? 'Loading library…' : 'Copy from Library…'}</option>
                              {interpretationTemplates.map((template) => (
                                <option key={template.id} value={template.id}>{template.title || template.name || 'Clinical interpretation'}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: '11px', padding: '4px 8px' }}
                              onClick={() => updateTestPrintSetting(group.id, 'skipInterpretation', true)}
                              title="Hide interpretation for this test from entry & print"
                            >
                              Hide / Skip
                            </button>
                          </div>
                        </div>
                        <RichInterpretationEditor
                          key={`${caseId}:${group.id}`}
                          initialValue={testInterpretations[group.id] || ''}
                          onChange={(html) => setTestInterpretations((prev) => ({ ...prev, [group.id]: html }))}
                          minHeight="130px"
                          placeholder={`Enter clinical interpretation for ${group.name}...`}
                        />
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}

            {/* Dedicated Notes / Remarks / Advice Fields (matching Labsmart) */}
            {(() => {
              const primaryKey = testGroups[0]?.id || 'default';
              const gn = groupNotes[primaryKey] || {};
              const updateGn = (patch: Partial<typeof gn>) => {
                setGroupNotes((prev) => {
                  const next = { ...prev, [primaryKey]: { ...(prev[primaryKey] || {}), ...patch } };
                  if (caseId) localStorage.setItem(`labsmart_report_group_notes_${caseId}`, JSON.stringify(next));
                  return next;
                });
              };
              return (
                <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {(gn.showNotes || gn.notes) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 28px', gap: '10px', alignItems: 'center' }}>
                      <label style={{ fontSize: '13px', fontWeight: 700, fontStyle: 'italic', color: '#1e293b' }}>Notes</label>
                      <textarea
                        rows={2}
                        className="input-control"
                        value={gn.notes || ''}
                        placeholder="Enter clinical notes..."
                        onChange={(e) => updateGn({ notes: e.target.value, showNotes: true })}
                        style={{ fontSize: '13px', resize: 'vertical' }}
                      />
                      <button type="button" title="Remove Notes" onClick={() => updateGn({ notes: '', showNotes: false })} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><Trash2 size={15} /></button>
                    </div>
                  )}
                  {(gn.showRemarks || gn.remarks) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 28px', gap: '10px', alignItems: 'center' }}>
                      <label style={{ fontSize: '13px', fontWeight: 700, fontStyle: 'italic', color: '#1e293b' }}>Remarks</label>
                      <textarea
                        rows={2}
                        className="input-control"
                        value={gn.remarks || ''}
                        placeholder="Enter technician or QC remarks..."
                        onChange={(e) => updateGn({ remarks: e.target.value, showRemarks: true })}
                        style={{ fontSize: '13px', resize: 'vertical' }}
                      />
                      <button type="button" title="Remove Remarks" onClick={() => updateGn({ remarks: '', showRemarks: false })} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><Trash2 size={15} /></button>
                    </div>
                  )}
                  {(gn.showAdvice || gn.advice) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 28px', gap: '10px', alignItems: 'center' }}>
                      <label style={{ fontSize: '13px', fontWeight: 700, fontStyle: 'italic', color: '#1e293b' }}>Advice</label>
                      <textarea
                        rows={2}
                        className="input-control"
                        value={gn.advice || ''}
                        placeholder="Enter follow-up or clinical advice..."
                        onChange={(e) => updateGn({ advice: e.target.value, showAdvice: true })}
                        style={{ fontSize: '13px', resize: 'vertical' }}
                      />
                      <button type="button" title="Remove Advice" onClick={() => updateGn({ advice: '', showAdvice: false })} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><Trash2 size={15} /></button>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {!(gn.showNotes || gn.notes) && (
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => updateGn({ showNotes: true })}>
                        + Add notes
                      </button>
                    )}
                    {!(gn.showRemarks || gn.remarks) && (
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => updateGn({ showRemarks: true })}>
                        + Add remarks
                      </button>
                    )}
                    {!(gn.showAdvice || gn.advice) && (
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => updateGn({ showAdvice: true })}>
                        + Add advices
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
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
            disabled={readyCaseId !== caseId || status === 'Signed off' || isSavingDraft || isMarkingFinal || isSigningOff}
            onClick={handleSaveOnly}
            style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Save size={15} />
            <span>Save only</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={readyCaseId !== caseId || status === 'Signed off' || isMarkingFinal || isSavingDraft || isSigningOff}
            onClick={handleMarkFinal}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              color: status === 'Final' ? '#0369a1' : '#0284c7',
              borderColor: '#0284c7',
              backgroundColor: status === 'Final' ? '#e0f2fe' : undefined,
              fontWeight: status === 'Final' ? 700 : 600,
              cursor: isMarkingFinal || isSigningOff ? 'not-allowed' : undefined,
            }}
          >
            {isMarkingFinal ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
            <span>{isMarkingFinal ? 'Finalizing...' : status === 'Final' ? 'Finalized ✓' : 'Mark Final'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={readyCaseId !== caseId || status === 'Signed off' || isSigningOff || isMarkingFinal || isSavingDraft}
            onClick={() => setIsSignOffConfirmOpen(true)}
            style={{
              padding: '8px 22px',
              fontSize: '13px',
              backgroundColor: '#16a34a',
              borderColor: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: isSigningOff || isMarkingFinal || isSavingDraft ? 0.7 : 1,
              cursor: isSigningOff || isMarkingFinal || isSavingDraft ? 'not-allowed' : undefined,
            }}
          >
            {isSigningOff ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            <span>{isSigningOff ? 'Authorizing...' : 'Sign off & Authorize'}</span>
          </button>
        </div>
      </div>

      {reorderTargetId && (() => {
        const target = testGroups.find(group => group.id === reorderTargetId);
        if (!target) return null;
        const blocks = reorderBlocks(target.parameters);
        return <Modal isOpen onClose={() => setReorderTargetId(null)} title={`Reorder ${target.name}`} footer={<button type="button" className="btn btn-primary" onClick={() => setReorderTargetId(null)}>Done</button>}>
          <p>Move sections and individual parameters. Save the report to keep this order.</p>
          {blocks.map((block, blockIndex) => <div key={block[0].id} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: 8, marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ flex: 1 }}>{block[0].groupBy || block[0].name}</strong>
              {[-1, 1].map(direction => <button key={direction} type="button" disabled={blockIndex + direction < 0 || blockIndex + direction >= blocks.length} aria-label={`Move ${block[0].groupBy || block[0].name} ${direction < 0 ? 'up' : 'down'}`} onClick={() => {
                const next = blocks.slice(); [next[blockIndex], next[blockIndex + direction]] = [next[blockIndex + direction], next[blockIndex]];
                updateParameterOrder(target.id, next.flat());
              }}>{direction < 0 ? '↑' : '↓'}</button>)}
            </div>
            {block[0].groupBy && block.map((item, childIndex) => <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 16, marginTop: 6 }}>
              <span style={{ flex: 1 }}>{item.name}</span>
              {[-1, 1].map(direction => <button key={direction} type="button" disabled={childIndex + direction < 0 || childIndex + direction >= block.length} aria-label={`Move ${item.name} ${direction < 0 ? 'up' : 'down'} within ${block[0].groupBy}`} onClick={() => {
                const next = blocks.map(entries => entries.slice()); [next[blockIndex][childIndex], next[blockIndex][childIndex + direction]] = [next[blockIndex][childIndex + direction], next[blockIndex][childIndex]];
                updateParameterOrder(target.id, next.flat());
              }}>{direction < 0 ? '↑' : '↓'}</button>)}
            </div>)}
          </div>)}
        </Modal>;
      })()}
      {normalTarget && normalTarget.testId && <NormalValuesEditor testId={normalTarget.testId} parameterId={normalTarget.id} name={normalTarget.name} caseId={caseId} snapshot={normalTarget.snapshotParameter} onClose={() => setNormalTarget(null)} onSaved={async () => {
        if (!caseId) throw new Error('A saved case is required to refresh the reference range.');
        const res = await pathologyApi.getParams(caseId);
        const fresh = res.data?.tests?.find((t: any) => (t.testId || t.id) === normalTarget.testId)?.parameters?.find((p: any) => p.id === normalTarget.id);
        if (!fresh) throw new Error('Saved, but could not refresh the parameter. Reload the page.');
        setParams(prev => prev.map(p => p.id === normalTarget.id && p.testId === normalTarget.testId ? { ...p, reference: fresh.referenceInterval || fresh.displayRange || '', displayRange: fresh.displayRange || '', lower: fresh.matchedRange?.lowerBound ?? 0, upper: fresh.matchedRange?.upperBound ?? 0, hasMatchedRange: Boolean(fresh.matchedRange) && fresh.selectType !== 'text', lowerOperator: fresh.matchedRange?.lowerOperator, upperOperator: fresh.matchedRange?.upperOperator } : p));
        if (normalTarget.snapshotParameter) setStatus('In progress');
        showToast('Normal values updated');
      }} />}
      {/* Sign-off Confirmation Modal */}
      {isSignOffConfirmOpen && (
        <ConfirmationModal
          isOpen={isSignOffConfirmOpen}
          onClose={() => { if (!isSigningOff) setIsSignOffConfirmOpen(false); }}
          onConfirm={handleConfirmSignOff}
          title="Sign Off Diagnostic Report?"
          message={`Are you sure you want to clinically authorize and sign off report #${regNo} for ${patientName}?`}
          confirmLabel={isSigningOff ? 'Authorizing...' : 'Sign Off'}
          cancelLabel="Continue Editing"
          variant="warning"
        />
      )}

      {/* Full-Screen Clinical Processing Overlay (Mark Final / Sign Off) */}
      {(isMarkingFinal || isSigningOff) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <style>{`
            @keyframes lisSpinRing {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
            @keyframes lisProgressSlide {
              0% { transform: translateX(-100%); }
              50% { transform: translateX(60%); }
              100% { transform: translateX(220%); }
            }
          `}</style>
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.35)',
              padding: '28px 28px 24px',
              textAlign: 'center',
              fontFamily: 'Inter, -apple-system, sans-serif',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '68px',
                height: '68px',
                margin: '0 auto 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  border: '3px solid #e2e8f0',
                  borderTopColor: isSigningOff ? '#16a34a' : '#0284c7',
                  borderRightColor: isSigningOff ? '#4ade80' : '#38bdf8',
                  animation: 'lisSpinRing 0.9s linear infinite',
                }}
              />
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  backgroundColor: isSigningOff ? '#f0fdf4' : '#f0f9ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: isSigningOff ? '#16a34a' : '#0284c7',
                }}
              >
                {isSigningOff ? <ShieldCheck size={24} /> : <CheckCircle2 size={24} />}
              </div>
            </div>

            <div style={{ fontSize: '17px', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>
              {isSigningOff ? 'Authorizing & Signing Off Report' : 'Finalizing Diagnostic Report'}
            </div>
            <div style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, marginBottom: '18px' }}>
              {isSigningOff
                ? `Locking validated results, clinical flags, and digital authorization for #${regNo || 'case'}...`
                : `Saving results, reference intervals, and marking #${regNo || 'case'} as Final...`}
            </div>

            <div
              style={{
                height: '5px',
                width: '100%',
                backgroundColor: '#e2e8f0',
                borderRadius: '999px',
                overflow: 'hidden',
                marginBottom: '14px',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: '45%',
                  borderRadius: '999px',
                  background: isSigningOff
                    ? 'linear-gradient(90deg, #16a34a, #4ade80)'
                    : 'linear-gradient(90deg, #0284c7, #38bdf8)',
                  animation: 'lisProgressSlide 1.4s ease-in-out infinite',
                }}
              />
            </div>

            <div style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', letterSpacing: '0.02em' }}>
              Please wait — do not refresh or close this window
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
};
