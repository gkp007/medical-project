import React, { useState, useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import { Card } from '../../components/atoms/Card';
import { NumericInput } from '../../components/atoms/Input';
import { Modal } from '../../components/atoms/Modal';
import { ConfirmationModal } from '../../components/organisms/modals/ConfirmationModal';
import { mastersApi } from '../../services/api';
import { RichInterpretationEditor } from '../lab/RichInterpretationEditor';
import { NormalValuesEditor } from '../lab/NormalValuesEditor';
import {
  Plus,
  Download,
  Search,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Edit2,
  Eye,
  Filter,
  ArrowLeft,
  Trash2,
  HelpCircle,
  Layers,
  FileText,
  Activity,
  ListOrdered,
  ChevronRight,
  Sparkles,
  Save,
  X,
  ChevronsUpDown,
} from 'lucide-react';
import type { LabTestDetail } from './allLabsmartTestsData';
import { TESTS_LIBRARY_DATA, PANELS_LIBRARY_DATA } from '../lab/interpretationsLibraryData';

export type AgeUnit = 'Years' | 'Days' | 'Months';
export type RangeSex = 'Any' | 'Male' | 'Female' | 'Other';

export interface DemographicRange {
  id: string;
  gender: RangeSex;
  minAge: number;
  minAgeUnit: AgeUnit;
  maxAge: number;
  maxAgeUnit: AgeUnit;
  lowerValue: number;
  upperValue: number;
  displayRange: string;
}

export interface NormalValueConfig {
  selectType: 'numeric_range' | 'text';
  textualNormal?: string;
  ranges: DemographicRange[];
}

export interface TestSubParameter {
  id: string;
  order: number;
  name: string;
  unit: string;
  isOptional: boolean;
  inputType?: 'decimal' | 'string' | 'text';
  groupBy?: string;
  normalValues: NormalValueConfig;
}



interface TestMasterPageProps {
  onNavigate?: (screen: string) => void;
}

export const TestMasterPage: React.FC<TestMasterPageProps> = ({ onNavigate }) => {
  const [tests, setTests] = useState<LabTestDetail[]>([]);
  const [missingReferenceOnly, setMissingReferenceOnly] = useState(false);
  const [categories, setCategories] = useState<string[]>(['All']);
  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    const preselected = localStorage.getItem('labsmart_selected_category');
    if (preselected) {
      localStorage.removeItem('labsmart_selected_category');
      return preselected;
    }
    return sessionStorage.getItem('labsmart_tests_category') || 'All';
  });
  const [searchQuery, setSearchQuery] = useState<string>(
    () => sessionStorage.getItem('labsmart_tests_search') || ''
  );

  useEffect(() => {
    sessionStorage.setItem('labsmart_tests_category', selectedCategory);
  }, [selectedCategory]);

  useEffect(() => {
    sessionStorage.setItem('labsmart_tests_search', searchQuery);
  }, [searchQuery]);

  // Navigation mode: 'list' (Test Database) or 'detail' (view test)
  const [viewMode, setViewMode] = useState<'list' | 'detail'>('list');
  const [activeTest, setActiveTest] = useState<LabTestDetail | null>(null);

  // Unit searchable dropdown & Add New Unit modal
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = useState(false);
  const [unitSearchQuery, setUnitSearchQuery] = useState('');
  const [isAddUnitModalOpen, setIsAddUnitModalOpen] = useState(false);
  const [newUnitValue, setNewUnitValue] = useState('');
  const unitDropdownRef = useRef<HTMLDivElement>(null);
  const [unitOptions, setUnitOptions] = useState<string[]>(() => {
    const defaults = [
      '%', 'AU/mL', 'cumm', 'fL', 'FL', 'g', 'g/dl', 'g/dL', 'IU/L', 'IU/mL',
      'mg/dL', 'mg/L', 'mIU/mL', 'mmol/L', 'ng/mL', 'pg', 'pg/mL', 'U/L',
      '/cumm', '/HPF', '/mcL', 'cells/cumm', 'mm/hr', 'Minutes', 'Seconds',
      'Index', 'Ratio', 'µg/dL', 'µmol/L',
    ];
    try {
      const saved = localStorage.getItem('lab_custom_units');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return Array.from(new Set([...defaults, ...parsed]));
        }
      }
    } catch {}
    return defaults;
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (unitDropdownRef.current && !unitDropdownRef.current.contains(e.target as Node)) {
        setIsUnitDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Normal value modal state
  const [isNormalValueModalOpen, setIsNormalValueModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    testId: string;
    parameterId?: string;
    parameterName: string;
    config: NormalValueConfig;
  } | null>(null);

  // Normal value modal editable state
  const [modalSelectType, setModalSelectType] = useState<'numeric_range' | 'text'>('numeric_range');
  const [modalTextualNormal, setModalTextualNormal] = useState('');
  const [modalRanges, setModalRanges] = useState<DemographicRange[]>([]);

  // Add / Edit Test Metadata Modal
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [testModalMode, setTestModalMode] = useState<'create_select_type' | 'create_form' | 'edit'>('create_select_type');
  const [selectedNewType, setSelectedNewType] = useState<LabTestDetail['testType']>('Single parameter');

  // Form states for new/edit test
  const [formName, setFormName] = useState('');
  const [formShortName, setFormShortName] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formUnit, setFormUnit] = useState('g/dl');
  const [formInputType, setFormInputType] = useState<'Single Line' | 'Numeric' | 'Paragraph' | 'Dropdown / Select'>('Single Line');
  const [formDefaultResult, setFormDefaultResult] = useState('');
  const [formIsOptional, setFormIsOptional] = useState(false);
  const [formPrice, setFormPrice] = useState('50');
  const [formMethod, setFormMethod] = useState('');
  const [formInstrument, setFormInstrument] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formComments, setFormComments] = useState('');
  const [formInterpretation, setFormInterpretation] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formAlwaysBold, setFormAlwaysBold] = useState(false);
  const [formPrintLineAfter, setFormPrintLineAfter] = useState(false);
  const [formDisplayNameInReport, setFormDisplayNameInReport] = useState(true);
  const docEditorRef = useRef<HTMLDivElement>(null);
  const [modalDetailsTab, setModalDetailsTab] = useState<'more_details' | 'format_options'>('more_details');
  const [showModalNotes, setShowModalNotes] = useState(false);
  const [showModalComments, setShowModalComments] = useState(false);
  const [formTemplate, setFormTemplate] = useState<string>('default');
  const [activeUnitTargetIdx, setActiveUnitTargetIdx] = useState<number | null>(null);
  const [formParameters, setFormParameters] = useState<Array<{
    id: string;
    order: number;
    name: string;
    unit: string;
    inputType: string;
    groupBy?: string;
    defaultResult: string;
    isOptional: boolean;
    isRemoved?: boolean;
  }>>([
    { id: 'p_1', order: 1, name: '', unit: '', inputType: 'Single Line', groupBy: '', defaultResult: '', isOptional: false, isRemoved: false },
    { id: 'p_2', order: 2, name: '', unit: '', inputType: 'Single Line', groupBy: '', defaultResult: '', isOptional: false, isRemoved: false },
  ]);

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Sync with live backend tests if available
  useEffect(() => {
    const fetchLiveTests = async () => {
      try {
        const [res, unitsRes, categoriesRes] = await Promise.all([
          mastersApi.listTests(),
          mastersApi.listUnits().catch(() => ({ success: false, data: [] })),
          mastersApi.listCategories().catch(() => ({ success: false, data: [] })),
        ]);
        if (categoriesRes?.success && Array.isArray(categoriesRes.data)) {
          const names = categoriesRes.data.map((category: any) => category.name).filter(Boolean);
          setCategories(['All', ...names]);
          setSelectedCategory((current) => {
            if (current === 'All' || names.includes(current)) return current;
            sessionStorage.removeItem('labsmart_tests_category');
            return 'All';
          });
          setFormCategory((current) => current || names[0] || '');
        }
        if (unitsRes?.success && Array.isArray(unitsRes.data) && unitsRes.data.length > 0) {
          setUnitOptions((prev) => Array.from(new Set([...prev, ...unitsRes.data.map((u: any) => u.name)])));
        }
        if (res.success && Array.isArray(res.data)) {
          setTests(res.data.map((backendTest: any, index: number) => ({
            id: backendTest.id,
            order: index + 1,
            name: backendTest.name,
            shortName: backendTest.code,
            category: backendTest.department,
            testType: backendTest.testType,
            price: Number(backendTest.rate),
            displayNameInReport: backendTest.displayNameInReport,
            nestedTemplate: backendTest.nestedTemplate,
            ratelistEntries: [{ name: backendTest.name, fee: Number(backendTest.rate) }],
            panelsIncluded: [],
            parameters: (backendTest.parameters || []).map((parameter: any, parameterIndex: number) => ({
              id: parameter.id,
              order: parameter.sortOrder ?? parameterIndex + 1,
              name: parameter.name,
              unit: parameter.unit,
              isOptional: parameter.isOptional,
              inputType: parameter.inputType as any,
              groupBy: parameter.groupBy,
              normalValues: {
                selectType: parameter.ranges?.[0]?.textualNormal && !parameter.ranges[0].textualNormal.startsWith('{') ? 'text' : 'numeric_range',
                textualNormal: parameter.ranges?.[0]?.textualNormal && !parameter.ranges[0].textualNormal.startsWith('{') ? parameter.ranges[0].textualNormal : undefined,
                ranges: (parameter.ranges || []).map((range: any) => { let metadata: any = {}; try { metadata = JSON.parse(range.textualNormal || '{}'); } catch {} return ({
                  id: range.id,
                  gender: range.gender || 'Any', minAge: range.minAge, maxAge: range.maxAge,
                  minAgeUnit: metadata.minAgeUnit || 'Years', maxAgeUnit: metadata.maxAgeUnit || 'Years', lowerValue: range.lowerBound,
                  upperValue: range.upperBound, displayRange: metadata.displayRange || `${range.lowerBound} - ${range.upperBound}`,
                }); }),
              },
            })),
          })));
        }
      } catch (err) {
        console.error('Failed to sync live tests:', err);
      }
    };
    fetchLiveTests();
  }, []);

  // Filtered tests in table
  const filteredTests = tests.filter((t) => {
    const matchesCat = selectedCategory === 'All' || t.category === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      t.name.toLowerCase().includes(q) ||
      t.shortName.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q);
    const needsReference = t.testType !== 'Document' && (!(t.parameters || []).length || (t.parameters || []).some(p => !p.normalValues?.ranges?.length && !p.normalValues?.textualNormal));
    return matchesCat && matchesSearch && (!missingReferenceOnly || needsReference);
  });

  // Open Normal Values Modal
  const handleOpenNormalValues = (test: LabTestDetail, subParam?: TestSubParameter) => {
    if (!subParam?.id && !test.parameters?.[0]?.id) { showToast('Add a parameter to the test before setting its normal values.'); return; }
    const targetName = subParam ? subParam.name : test.name;
    const currentConfig: NormalValueConfig = subParam
      ? subParam.normalValues
      : test.normalValues || {
        selectType: 'numeric_range',
        ranges: [
          {
            id: 'def_' + Date.now(),
            gender: 'Any',
            minAge: 0,
            minAgeUnit: 'Years',
            maxAge: 120,
            maxAgeUnit: 'Years',
            lowerValue: 0,
            upperValue: 100,
            displayRange: '0 - 100',
          },
        ],
      };

    setEditingTarget({
      testId: test.id,
      parameterId: subParam?.id,
      parameterName: targetName,
      config: currentConfig,
    });

    setModalSelectType(currentConfig.selectType);
    setModalTextualNormal(currentConfig.textualNormal || '');
    setModalRanges(
      currentConfig.ranges && currentConfig.ranges.length > 0
        ? JSON.parse(JSON.stringify(currentConfig.ranges))
        : [
          {
            id: 'range_' + Date.now(),
            gender: 'Any',
            minAge: 0,
            minAgeUnit: 'Years',
            maxAge: 120,
            maxAgeUnit: 'Years',
            lowerValue: 0,
            upperValue: 100,
            displayRange: '0 - 100',
          },
        ]
    );

    setIsNormalValueModalOpen(true);
  };

  // Add range row in modal
  const handleAddRangeRow = () => {
    const newRow: DemographicRange = {
      id: 'rng_' + Date.now(),
      gender: 'Any',
      minAge: 0,
      minAgeUnit: 'Years',
      maxAge: 120,
      maxAgeUnit: 'Years',
      lowerValue: 0,
      upperValue: 10,
      displayRange: '0 - 10',
    };
    setModalRanges([...modalRanges, newRow]);
  };

  // Delete range row
  const handleDeleteRangeRow = (index: number) => {
    if (modalRanges.length <= 1) {
      showToast('At least one demographic range is required.');
      return;
    }
    setModalRanges(modalRanges.filter((_, i) => i !== index));
  };

  // Update specific field in range row
  const handleRangeFieldChange = (index: number, field: keyof DemographicRange, value: any) => {
    setModalRanges((prev) => {
      const updated = [...prev];
      const target = { ...updated[index], [field]: value };

      // Automatically sync displayRange if lower or upper value is changed and wasn't manually typed differently
      if (field === 'lowerValue' || field === 'upperValue') {
        const lower = field === 'lowerValue' ? value : target.lowerValue;
        const upper = field === 'upperValue' ? value : target.upperValue;
        if (!target.displayRange || target.displayRange.includes('-')) {
          target.displayRange = `${lower} - ${upper}`;
        }
      }

      updated[index] = target;
      return updated;
    });
  };

  // Save Normal Values
  const handleSaveNormalValues = async () => {
    if (!editingTarget) return;

    const newConfig: NormalValueConfig = {
      selectType: modalSelectType,
      textualNormal: modalSelectType === 'text' ? modalTextualNormal : undefined,
      ranges: modalSelectType === 'numeric_range' ? modalRanges : [],
    };

    // Attempt backend sync
    try {
      await mastersApi.updateNormalValues(editingTarget.testId, {
        parameterId: editingTarget.parameterId,
        selectType: newConfig.selectType,
        textualNormal: newConfig.textualNormal,
        ranges: newConfig.ranges.map((r) => ({
          gender: r.gender,
          minAge: r.minAge,
          minAgeUnit: r.minAgeUnit,
          maxAge: r.maxAge,
          maxAgeUnit: r.maxAgeUnit,
          lowerBound: r.lowerValue,
          upperBound: r.upperValue,
          displayRange: r.displayRange,
        })),
      });
    } catch (err) {
      console.error('Failed to save normal values:', err);
      showToast('Could not save normal values. Please reload and try again.');
      return;
    }

    // Update in local state
    setTests((prevTests) =>
      prevTests.map((t) => {
        if (t.id !== editingTarget.testId) return t;

        if (editingTarget.parameterId && t.parameters) {
          // Update subparameter
          return {
            ...t,
            parameters: t.parameters.map((p) =>
              p.id === editingTarget.parameterId ? { ...p, normalValues: newConfig } : p
            ),
          };
        } else {
          // Update standalone test
          return {
            ...t,
            normalValues: newConfig,
          };
        }
      })
    );

    // If active test is open in detail view, update activeTest state too
    if (activeTest && activeTest.id === editingTarget.testId) {
      if (editingTarget.parameterId && activeTest.parameters) {
        setActiveTest({
          ...activeTest,
          parameters: activeTest.parameters.map((p) =>
            p.id === editingTarget.parameterId ? { ...p, normalValues: newConfig } : p
          ),
        });
      } else {
        setActiveTest({
          ...activeTest,
          normalValues: newConfig,
        });
      }
    }

    setIsNormalValueModalOpen(false);
    showToast(`Normal values for "${editingTarget.parameterName}" saved successfully.`);
  };

  useEffect(() => {
    if (isTestModalOpen && testModalMode !== 'create_select_type' && selectedNewType === 'Document' && docEditorRef.current) {
      const safeResult = DOMPurify.sanitize(formDefaultResult || '');
      if (docEditorRef.current.innerHTML !== safeResult) {
        docEditorRef.current.innerHTML = safeResult;
      }
    }
  }, [isTestModalOpen, testModalMode, selectedNewType]);

  // Open Edit Test Metadata Modal
  const handleOpenEditTest = (test: LabTestDetail) => {
    setSelectedNewType(test.testType);
    setFormName(test.name);
    setFormShortName(test.shortName);
    setFormCategory(test.category);
    setFormUnit(test.unit || 'g/dl');
    setFormPrice(String(test.price || 50));
    setFormDefaultResult(test.defaultResultText || '');
    setFormDisplayNameInReport(test.displayNameInReport ?? true);
    setFormMethod(test.method || '');
    setFormInstrument(test.instrument || '');
    setFormDescription(test.description || '');
    setFormComments(test.comments || '');
    setFormInterpretation(test.interpretation || '');
    setFormNotes(test.notes || '');
    setFormAlwaysBold(test.isAlwaysBold || false);
    setFormPrintLineAfter(test.printLineAfter || false);

    setTestModalMode('edit');
    setIsTestModalOpen(true);
  };

  // Open Create Test Flow
  const handleOpenCreateTest = () => {
    setSelectedNewType('Single parameter');
    setFormName('');
    setFormShortName('');
    setFormCategory(categories.find((category) => category !== 'All') || '');
    setFormUnit('g/dl');
    setFormPrice('100');
    setFormDefaultResult('');
    setFormDisplayNameInReport(true);
    setFormMethod('');
    setFormInstrument('');
    setFormDescription('');
    setFormComments('');
    setFormInterpretation('');
    setFormNotes('');
    setFormAlwaysBold(false);
    setFormPrintLineAfter(false);

    setTestModalMode('create_select_type');
    setIsTestModalOpen(true);
  };

  // Save Test (New or Edit)
  const handleSaveTest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const isMultiMode = selectedNewType === 'Multi parameter' || selectedNewType === 'Multiple nested parameters' || selectedNewType === 'Multi parameter nested';
    const mappedParams = isMultiMode
      ? formParameters
          .filter((p) => !p.isRemoved && p.name.trim())
          .map((p, idx) => ({
            id: p.id || `p_${Date.now()}_${idx}`,
            order: Number(p.order) || idx + 1,
            name: p.name.trim(),
            unit: p.unit || '',
            inputType: (p.inputType === 'Numeric' ? 'decimal' : p.inputType === 'Paragraph' ? 'text' : 'string') as 'decimal' | 'string' | 'text',
            groupBy: p.groupBy?.trim() || undefined,
            defaultResult: p.defaultResult || '',
            isOptional: Boolean(p.isOptional),
            isRemoved: Boolean(p.isRemoved),
            normalValues: { selectType: 'numeric_range' as const, ranges: [] },
          }))
      : undefined;

    if (testModalMode === 'edit' && activeTest) {
      const updated: LabTestDetail = {
        ...activeTest,
        name: formName,
        shortName: formShortName,
        category: formCategory,
        unit: formUnit,
        price: Number(formPrice) || 50,
        defaultResultText: formDefaultResult,
        displayNameInReport: formDisplayNameInReport,
        ...(mappedParams ? { parameters: mappedParams } : {}),
        method: formMethod,
        instrument: formInstrument,
        description: formDescription,
        comments: formComments,
        interpretation: formInterpretation,
        notes: formNotes,
        isAlwaysBold: formAlwaysBold,
        printLineAfter: formPrintLineAfter,
      };

      setTests((prev) => prev.map((t) => (t.id === activeTest.id ? updated : t)));
      setActiveTest(updated);
      showToast(`Updated test specification for "${formName}".`);
    } else {
      const newTest: LabTestDetail = {
        id: String(Date.now()),
        order: tests.length + 1,
        name: formName,
        shortName: formShortName || formName.substring(0, 4).toUpperCase(),
        category: formCategory,
        testType: selectedNewType,
        unit: formUnit,
        price: Number(formPrice) || 100,
        defaultResultText: formDefaultResult,
        displayNameInReport: formDisplayNameInReport,
        ...(mappedParams ? { parameters: mappedParams } : {}),
        description: formDescription,
        comments: formComments,
        method: formMethod,
        instrument: formInstrument,
        interpretation: formInterpretation,
        notes: formNotes,
        isAlwaysBold: formAlwaysBold,
        printLineAfter: formPrintLineAfter,
        normalValues: {
          selectType: 'numeric_range',
          ranges: [
            {
              id: 'def_' + Date.now(),
              gender: 'Any',
              minAge: 0,
              minAgeUnit: 'Years',
              maxAge: 120,
              maxAgeUnit: 'Years',
              lowerValue: 0,
              upperValue: 100,
              displayRange: '0 - 100',
            },
          ],
        },
      };

      setTests([...tests, newTest]);
      showToast(`New test "${formName}" created and added to database.`);
    }

    setIsTestModalOpen(false);
  };

  // =========================================================================
  // VIEW: TEST SPECIFICATION DETAIL (Image 2)
  // =========================================================================
  if (viewMode === 'detail' && activeTest) {
    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto', paddingBottom: '60px' }}>
        {/* Toast */}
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
              boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.25)',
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

        {/* Top Breadcrumb Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            style={{ background: 'none', border: 'none', color: '#0284c7', cursor: 'pointer', padding: 0, fontWeight: 700 }}
          >
            MASTER TEST LIST
          </button>
          <span>/</span>
          <span>{activeTest.category}</span>
          <span>/</span>
          <span style={{ color: '#0f172a' }}>{activeTest.name}</span>
        </div>

        {/* Two-Column Layout */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: '24px', alignItems: 'start' }}>
          {/* Main Left Column: Test Specifications */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
            {/* Header: Title + Edit button */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  style={{
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#475569',
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={14} />
                  <span>Back</span>
                </button>
                <h1 style={{ fontSize: '22px', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                  {activeTest.name} {activeTest.shortName ? `(${activeTest.shortName})` : ''}
                </h1>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (activeTest) {
                      localStorage.setItem('labsmart_active_test_id', activeTest.id);
                      window.history.pushState({}, '', `/37749971/lab_tests/${activeTest.id}/edit`);
                      if (onNavigate) {
                        onNavigate('edit_lab_test');
                      } else {
                        window.dispatchEvent(new PopStateEvent('popstate'));
                      }
                    }
                  }}
                  style={{
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <Edit2 size={13} />
                  <span>Edit</span>
                </button>
              </div>
            </div>

            {/* Description */}
            {activeTest.description && (
              <p style={{ fontSize: '13px', lineHeight: '1.6', color: '#334155', marginBottom: '20px' }}>
                {activeTest.description}
              </p>
            )}

            {/* Clinical Significance Table (Single Parameter e.g. Hemoglobin) */}
            {activeTest.increasedIn && activeTest.decreasedIn && (
              <div style={{ marginBottom: '24px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '10px 14px', width: '50%', borderRight: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 700 }}>
                        Increased in:
                      </th>
                      <th style={{ textAlign: 'left', padding: '10px 14px', width: '50%', color: '#0f172a', fontWeight: 700 }}>
                        Decreased in:
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ verticalAlign: 'top', padding: '12px 14px', borderRight: '1px solid #cbd5e1', color: '#334155', lineHeight: '1.6' }}>
                        {activeTest.increasedIn.map((item, idx) => (
                          <div key={idx} style={{ marginBottom: '4px' }}>{item}</div>
                        ))}
                      </td>
                      <td style={{ verticalAlign: 'top', padding: '12px 14px', color: '#334155', lineHeight: '1.6' }}>
                        {activeTest.decreasedIn.map((item, idx) => (
                          <div key={idx} style={{ marginBottom: '4px' }}>{item}</div>
                        ))}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Cell Causes Table (Multi Parameter e.g. DLC) */}
            {activeTest.cellCauses && (
              <div style={{ marginBottom: '24px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '10px 12px', width: '18%', borderRight: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 700 }}>
                        CELLS
                      </th>
                      <th style={{ textAlign: 'left', padding: '10px 12px', width: '41%', borderRight: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 700 }}>
                        INCREASED IN
                      </th>
                      <th style={{ textAlign: 'left', padding: '10px 12px', width: '41%', color: '#0f172a', fontWeight: 700 }}>
                        DECREASED IN
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTest.cellCauses.map((c, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a', borderRight: '1px solid #cbd5e1' }}>
                          {c.cell}
                        </td>
                        <td style={{ padding: '10px 12px', color: '#334155', borderRight: '1px solid #cbd5e1', lineHeight: '1.5' }}>
                          {c.increasedIn}
                        </td>
                        <td style={{ padding: '10px 12px', color: '#334155', lineHeight: '1.5' }}>
                          {c.decreasedIn}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Comments Box */}
            {activeTest.comments && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>
                  Comments:
                </div>
                <div style={{ fontSize: '12px', color: '#475569', lineHeight: '1.6', backgroundColor: '#f8fafc', padding: '12px 14px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  {activeTest.comments}
                </div>
              </div>
            )}

            {/* SINGLE PARAMETER NORMAL VALUES BLOCK */}
            {activeTest.testType === 'Single parameter' && (
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px', marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>UNIT: </span>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', marginLeft: '6px' }}>
                      {activeTest.unit || 'g/dl'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenNormalValues(activeTest)}
                    style={{
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                      borderRadius: '6px',
                      padding: '6px 14px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Edit2 size={13} />
                    <span>Edit normal values</span>
                  </button>
                </div>

                {/* Range summary preview */}
                <div style={{ fontSize: '12px' }}>
                  <div style={{ fontWeight: 600, color: '#475569', marginBottom: '8px' }}>
                    Current Biological Reference Ranges:
                  </div>
                  {activeTest.normalValues?.selectType === 'text' ? (
                    <div style={{ padding: '8px 12px', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 600 }}>
                      Textual Normal: "{activeTest.normalValues.textualNormal || 'Negative'}"
                    </div>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1', fontSize: '11px', color: '#475569' }}>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>SEX</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>MIN AGE</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>MAX AGE</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>LOWER</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>UPPER</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>DISPLAYED IN REPORT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeTest.normalValues?.ranges || []).map((r, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #f1f5f9', fontSize: '12px' }}>
                            <td style={{ padding: '6px 10px', fontWeight: 600 }}>{r.gender}</td>
                            <td style={{ padding: '6px 10px' }}>{r.minAge} {r.minAgeUnit}</td>
                            <td style={{ padding: '6px 10px' }}>{r.maxAge} {r.maxAgeUnit}</td>
                            <td style={{ padding: '6px 10px' }}>{r.lowerValue}</td>
                            <td style={{ padding: '6px 10px' }}>{r.upperValue}</td>
                            <td style={{ padding: '6px 10px', color: '#0284c7', fontWeight: 600 }}>
                              {r.displayRange || `${r.lowerValue} - ${r.upperValue}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* MULTI PARAMETER SUBTESTS TABLE (e.g. DLC, Blood Group) */}
            {activeTest.parameters && activeTest.parameters.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                    Parameters ({activeTest.parameters.length}):
                  </div>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>
                    Reorder parameters by drag 'n' drop
                  </span>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #e2e8f0', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ width: '60px', padding: '8px 12px', textAlign: 'left' }}>ORDER</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left' }}>NAME</th>
                      <th style={{ width: '90px', padding: '8px 12px', textAlign: 'left' }}>OPTIONAL</th>
                      <th style={{ width: '80px', padding: '8px 12px', textAlign: 'left' }}>UNIT</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left' }}>NORMAL VALUE</th>
                      <th style={{ width: '150px', padding: '8px 12px', textAlign: 'center' }}>ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTest.parameters.map((p, idx) => (
                      <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '10px 12px', color: '#64748b' }}>{idx + 1}.</td>
                        <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>{p.name}</td>
                        <td style={{ padding: '10px 12px', color: '#64748b' }}>{p.isOptional ? 'Yes' : 'No'}</td>
                        <td style={{ padding: '10px 12px', color: '#0f172a', fontWeight: 500 }}>{p.unit || '—'}</td>
                        <td style={{ padding: '10px 12px', color: '#0284c7', fontWeight: 600 }}>
                          {p.normalValues.selectType === 'text'
                            ? p.normalValues.textualNormal || 'Textual'
                            : p.normalValues.ranges[0]?.displayRange ||
                            `${p.normalValues.ranges[0]?.lowerValue} - ${p.normalValues.ranges[0]?.upperValue}`}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenNormalValues(activeTest, p)}
                            style={{
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              borderRadius: '4px',
                              padding: '4px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Edit2 size={11} />
                            <span>Edit normal values</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* DOCUMENT DEFAULT RESULT PREVIEW */}
            {activeTest.testType === 'Document' && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>
                  Default Template Text:
                </div>
                {activeTest.defaultResultText && /<[a-z][\s\S]*>/i.test(activeTest.defaultResultText) ? (
                  <div
                    style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '14px', fontSize: '12px', lineHeight: '1.6', color: '#334155' }}
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(activeTest.defaultResultText) }}
                  />
                ) : (
                  <pre style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '14px', fontSize: '12px', lineHeight: '1.6', color: '#334155', whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
                    {activeTest.defaultResultText || 'No default template specified.'}
                  </pre>
                )}
              </div>
            )}

            {/* Create similar test link */}
            <div style={{ marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => {
                  setSelectedNewType(activeTest.testType);
                  setFormName(activeTest.name + ' (Copy)');
                  setFormShortName((activeTest.shortName || '') + '2');
                  setFormCategory(activeTest.category);
                  setFormUnit(activeTest.unit || 'g/dl');
                  setFormPrice(String(activeTest.price || 100));
                  setFormDescription(activeTest.description || '');
                  setFormComments(activeTest.comments || '');
                  setTestModalMode('create_form');
                  setIsTestModalOpen(true);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#0284c7',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Plus size={14} />
                <span>Create similar test</span>
              </button>
            </div>
          </div>

          {/* Right Column: Ratelist & Panel Links */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Card 1: Available in ratelist under names */}
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '12px' }}>
                Available in ratelist under names:
              </h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                    <th style={{ width: '40px', padding: '6px 8px', textAlign: 'left' }}>S. NO.</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>NAME</th>
                    <th style={{ width: '60px', padding: '6px 8px', textAlign: 'right' }}>FEE</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeTest.ratelistEntries || [{ name: activeTest.name, fee: activeTest.price || 50 }]).map((r, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f8fafc' }}>
                      <td style={{ padding: '8px', color: '#64748b' }}>{i + 1}.</td>
                      <td style={{ padding: '8px', fontWeight: 600, color: '#0284c7' }}>{r.name}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, color: '#0f172a' }}>{r.fee}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  onClick={() => showToast('Linked to ratelist entry.')}
                  style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <Plus size={13} />
                  <span>Link to ratelist entry</span>
                </button>
              </div>
            </div>

            {/* Card 2: Available in panels under names */}
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '12px' }}>
                Available in panels under names:
              </h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                    <th style={{ width: '40px', padding: '6px 8px', textAlign: 'left' }}>S. NO.</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>NAME</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeTest.panelsIncluded || []).length === 0 ? (
                    <tr>
                      <td colSpan={2} style={{ padding: '10px', color: '#94a3b8', fontStyle: 'italic' }}>
                        Not mapped to any panels yet.
                      </td>
                    </tr>
                  ) : (
                    activeTest.panelsIncluded!.map((p, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #f8fafc' }}>
                        <td style={{ padding: '8px', color: '#64748b' }}>{i + 1}</td>
                        <td style={{ padding: '8px', fontWeight: 600, color: '#0f172a' }}>{p.name}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Modal: Edit Normal Values */}
        {renderNormalValueModal()}
        {renderTestModal()}
      </div>
    );
  }

  // =========================================================================
  // VIEW: TEST DATABASE MASTER LIST (Image 1)
  // =========================================================================
  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', position: 'relative' }}>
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
            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.25)',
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

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, color: '#0f172a' }}>
          Test database
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenCreateTest}
            style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#0284c7', borderColor: '#0284c7', color: '#ffffff' }}
          >
            <Plus size={15} />
            <span>Add new</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (onNavigate) {
                onNavigate('lab_tests_library');
              } else {
                window.history.pushState({}, '', '/37749971/lab_tests_library');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }
            }}
            style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#0284c7', borderColor: '#0284c7', color: '#ffffff' }}
          >
            <Plus size={15} />
            <span>Import</span>
          </button>
        </div>
      </div>

      {/* Advisory Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '12px 16px',
          borderRadius: '8px',
          backgroundColor: '#eff6ff',
          border: '1px solid #bfdbfe',
          color: '#1e40af',
          fontSize: '13px',
          marginBottom: '16px',
        }}
      >
        <AlertCircle size={18} color="#2563eb" style={{ flexShrink: 0 }} />
        <div>
          <strong>Important: </strong> It is required that your laboratory proofreads and updates the provided reference range before using it for printing lab reports.
        </div>
      </div>

      {/* Horizontal Category Filter Strip */}
      <div style={{ marginBottom: '14px' }}>
        <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
          <Filter size={13} />
          <span>Filter by category:</span>
        </div>
        <div
          style={{
            display: 'flex',
            gap: '6px',
            overflowX: 'auto',
            paddingBottom: '4px',
            scrollbarWidth: 'thin',
          }}
        >
          {categories.map((cat) => {
            const isActive = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                style={{
                  padding: '5px 14px',
                  borderRadius: '16px',
                  fontSize: '12px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  border: isActive ? '1px solid #0284c7' : '1px solid #cbd5e1',
                  backgroundColor: isActive ? '#0284c7' : '#ffffff',
                  color: isActive ? '#ffffff' : '#475569',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search and reference review */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: '14px', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={missingReferenceOnly} onChange={e => setMissingReferenceOnly(e.target.checked)} /> Missing reference values or parameters</label>
        <div style={{ position: 'relative', width: '280px' }}>
          <Search size={16} style={{ position: 'absolute', left: '10px', top: '9px', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search in page..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input-control"
            style={{ paddingLeft: '32px', height: '34px', fontSize: '13px' }}
          />
        </div>
      </div>

      {/* Test Database Table */}
      <div className="table-container" style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <table className="data-table">
          <thead>
            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th style={{ width: '70px' }}>ORDER</th>
              <th>NAME</th>
              <th style={{ width: '150px' }}>SHORT NAME</th>
              <th style={{ width: '160px' }}>TEST TYPE</th>
              <th style={{ width: '180px' }}>CATEGORY</th>
              <th style={{ width: '140px', textAlign: 'center' }}>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {filteredTests.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                  No tests found matching "{searchQuery}" in category "{selectedCategory}".
                </td>
              </tr>
            ) : (
              filteredTests.map((t, idx) => (
                <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ fontSize: '13px', color: '#64748b' }}>{idx + 1}.</td>
                  <td>
                    <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '13px' }}>
                      {t.name}
                    </div>
                  </td>
                  <td style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                    {t.shortName || '-'}
                  </td>
                  <td>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '12px',
                        backgroundColor:
                          t.testType === 'Single parameter'
                            ? '#eff6ff'
                            : t.testType === 'Multi parameter' || t.testType === 'Multiple nested parameters'
                              ? '#f0fdf4'
                              : '#fef3c7',
                        color:
                          t.testType === 'Single parameter'
                            ? '#1d4ed8'
                            : t.testType === 'Multi parameter' || t.testType === 'Multiple nested parameters'
                              ? '#15803d'
                              : '#b45309',
                      }}
                    >
                      {t.testType}
                    </span>
                  </td>
                  <td>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '12px',
                        backgroundColor: '#f1f5f9',
                        color: '#475569',
                      }}
                    >
                      {t.category}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          localStorage.setItem('labsmart_active_test_id', t.id);
                          window.history.pushState({}, '', `/37749971/lab_tests/${t.id}/edit`);
                          if (onNavigate) {
                            onNavigate('edit_lab_test');
                          } else {
                            window.dispatchEvent(new PopStateEvent('popstate'));
                          }
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#0284c7',
                          fontSize: '13px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                        }}
                      >
                        <Edit2 size={12} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          localStorage.setItem('labsmart_active_test_id', t.id);
                          window.history.pushState({}, '', `/37749971/lab_tests/${t.id}`);
                          if (onNavigate) {
                            onNavigate('view_lab_test');
                          } else {
                            window.dispatchEvent(new PopStateEvent('popstate'));
                          }
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#0284c7',
                          fontSize: '13px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                        }}
                      >
                        <Eye size={13} />
                        <span>View</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {renderNormalValueModal()}
      {renderTestModal()}
    </div>
  );

  // =========================================================================
  // MODAL: NORMAL VALUE MODAL (Image 3)
  // =========================================================================
  function renderNormalValueModal() {
    if (!isNormalValueModalOpen || !editingTarget) return null;
    const parameterId = editingTarget.parameterId || tests.find(t => t.id === editingTarget.testId)?.parameters?.[0]?.id;
    if (parameterId) return <NormalValuesEditor testId={editingTarget.testId} parameterId={parameterId} name={editingTarget.parameterName} onClose={() => setIsNormalValueModalOpen(false)} onSaved={async () => {
      const res = await mastersApi.getTestById(editingTarget.testId);
      const p = res.data?.parameters?.find((item: any) => item.id === parameterId);
      if (!p) throw new Error('Saved, but the parameter could not be refreshed.');
      const rows = p.ranges || [];
      const config: NormalValueConfig = {
        selectType: rows[0]?.selectType === 'text' ? 'text' : 'numeric_range',
        textualNormal: rows[0]?.selectType === 'text' ? rows[0].displayRange : undefined,
        ranges: rows[0]?.selectType === 'text' ? [] : rows.map((r: any) => ({ id: r.id, gender: r.gender, minAge: r.minAge, minAgeUnit: r.minAgeUnit, maxAge: r.maxAge, maxAgeUnit: r.maxAgeUnit, lowerValue: r.lowerBound, upperValue: r.upperBound, displayRange: r.displayRange })),
      };
      const update = (test: LabTestDetail): LabTestDetail => test.id !== editingTarget.testId ? test : { ...test, normalValues: config, parameters: test.parameters?.map(item => item.id === parameterId ? { ...item, normalValues: config } : item) };
      setTests(prev => prev.map(update));
      setActiveTest(prev => prev ? update(prev) : prev);
      showToast('Normal values updated');
    }} />;

    return (
      <Modal
        isOpen={isNormalValueModalOpen}
        onClose={() => setIsNormalValueModalOpen(false)}
        title={`Normal value - ${editingTarget.parameterName}`}
        size="lg"
      >
        <div style={{ padding: '4px 0' }}>
          {/* Select Type Dropdown */}
          <div style={{ marginBottom: '18px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
              Select type
            </label>
            <select
              value={modalSelectType}
              onChange={(e) => setModalSelectType(e.target.value as any)}
              className="select-control"
              style={{ width: '220px', height: '36px', fontSize: '13px' }}
            >
              <option value="numeric_range">Numeric range</option>
              <option value="text">Text</option>
            </select>
          </div>

          {/* Conditional Body: Numeric range vs Text */}
          {modalSelectType === 'numeric_range' ? (
            <div>
              {/* Range Table */}
              <div style={{ overflowX: 'auto', marginBottom: '16px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ color: '#475569', fontSize: '11px', fontWeight: 600, borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ width: '30px', padding: '6px' }}></th>
                      <th style={{ width: '100px', padding: '6px', textAlign: 'left' }}>* Sex</th>
                      <th style={{ width: '140px', padding: '6px', textAlign: 'left' }}>* Min. age</th>
                      <th style={{ width: '140px', padding: '6px', textAlign: 'left' }}>* Max. age</th>
                      <th style={{ width: '100px', padding: '6px', textAlign: 'left' }}>* Lower value</th>
                      <th style={{ width: '100px', padding: '6px', textAlign: 'left' }}>* Upper value</th>
                      <th style={{ padding: '6px', textAlign: 'left' }}>Displayed in report as</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modalRanges.map((row, idx) => (
                      <tr key={row.id || idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        {/* Delete row */}
                        <td style={{ padding: '6px', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleDeleteRangeRow(idx)}
                            title="Delete tier"
                            style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}
                          >
                            <Trash2 size={14} className="hover:text-red-500" />
                          </button>
                        </td>

                        {/* Sex */}
                        <td style={{ padding: '6px' }}>
                          <select
                            value={row.gender}
                            onChange={(e) => handleRangeFieldChange(idx, 'gender', e.target.value)}
                            className="select-control"
                            style={{ height: '32px', fontSize: '12px' }}
                          >
                            <option value="Any">Any</option>
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                          </select>
                        </td>

                        {/* Min Age (Number + Unit) */}
                        <td style={{ padding: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center' }}>
                            <NumericInput
                              type="number"
                              min="0"
                              value={row.minAge}
                              onChange={(e) => handleRangeFieldChange(idx, 'minAge', Number(e.target.value))}
                              className="input-control"
                              style={{ width: '55px', height: '32px', fontSize: '12px', borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
                            />
                            <select
                              value={row.minAgeUnit}
                              onChange={(e) => handleRangeFieldChange(idx, 'minAgeUnit', e.target.value)}
                              className="select-control"
                              style={{ width: '75px', height: '32px', fontSize: '11px', borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none' }}
                            >
                              <option value="Days">Days</option>
                              <option value="Months">Months</option>
                              <option value="Years">Years</option>
                            </select>
                          </div>
                        </td>

                        {/* Max Age (Number + Unit) */}
                        <td style={{ padding: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center' }}>
                            <NumericInput
                              type="number"
                              min="0"
                              value={row.maxAge}
                              onChange={(e) => handleRangeFieldChange(idx, 'maxAge', Number(e.target.value))}
                              className="input-control"
                              style={{ width: '55px', height: '32px', fontSize: '12px', borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
                            />
                            <select
                              value={row.maxAgeUnit}
                              onChange={(e) => handleRangeFieldChange(idx, 'maxAgeUnit', e.target.value)}
                              className="select-control"
                              style={{ width: '75px', height: '32px', fontSize: '11px', borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none' }}
                            >
                              <option value="Days">Days</option>
                              <option value="Months">Months</option>
                              <option value="Years">Years</option>
                            </select>
                          </div>
                        </td>

                        {/* Lower value */}
                        <td style={{ padding: '6px' }}>
                          <NumericInput
                            type="number"
                            step="any"
                            value={row.lowerValue}
                            onChange={(e) => handleRangeFieldChange(idx, 'lowerValue', parseFloat(e.target.value) || 0)}
                            className="input-control"
                            style={{ height: '32px', fontSize: '12px' }}
                          />
                        </td>

                        {/* Upper value */}
                        <td style={{ padding: '6px' }}>
                          <NumericInput
                            type="number"
                            step="any"
                            value={row.upperValue}
                            onChange={(e) => handleRangeFieldChange(idx, 'upperValue', parseFloat(e.target.value) || 0)}
                            className="input-control"
                            style={{ height: '32px', fontSize: '12px' }}
                          />
                        </td>

                        {/* Displayed in report as */}
                        <td style={{ padding: '6px' }}>
                          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            <input
                              type="text"
                              value={row.displayRange}
                              onChange={(e) => handleRangeFieldChange(idx, 'displayRange', e.target.value)}
                              placeholder={`${row.lowerValue} - ${row.upperValue}`}
                              className="input-control"
                              style={{ height: '32px', fontSize: '12px', paddingRight: '24px' }}
                            />
                            <Edit2 size={11} style={{ position: 'absolute', right: '8px', color: '#94a3b8', pointerEvents: 'none' }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Add more button */}
              <div style={{ marginBottom: '20px' }}>
                <button
                  type="button"
                  onClick={handleAddRangeRow}
                  style={{
                    backgroundColor: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    borderRadius: '4px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Plus size={14} />
                  <span>Add more</span>
                </button>
              </div>
            </div>
          ) : (
            /* Textual Normal Value Form */
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Normal Value / Finding text
              </label>
              <textarea
                rows={4}
                value={modalTextualNormal}
                onChange={(e) => setModalTextualNormal(e.target.value)}
                placeholder="e.g. Negative, Non-reactive, Nil, A / B / AB / O Positive"
                className="input-control"
                style={{ fontSize: '13px', padding: '10px' }}
              />
              <span style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                This exact text will be displayed under the reference range column on patient diagnostic reports.
              </span>
            </div>
          )}

          {/* Modal Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsNormalValueModalOpen(false)}
              style={{ fontSize: '13px' }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveNormalValues}
              style={{ fontSize: '13px', backgroundColor: '#0284c7', borderColor: '#0284c7' }}
            >
              Update
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  // =========================================================================
  // MODAL: ADD / EDIT TEST FORM (Labsmart /lab_tests/select_type flow)
  // =========================================================================
  function renderTestModal() {
    if (!isTestModalOpen) return null;

    if (testModalMode === 'create_select_type') {
      return (
        <Modal
          isOpen={isTestModalOpen}
          onClose={() => setIsTestModalOpen(false)}
          title="Select type of test result"
          size="md"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '6px 0' }}>
            <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>
              Choose the structural type of test result template:
            </p>

            {/* Type 1: Single Parameter */}
            <div
              onClick={() => {
                setSelectedNewType('Single parameter');
                setTestModalMode('create_form');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                padding: '14px 16px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                cursor: 'pointer',
                backgroundColor: '#ffffff',
                transition: 'all 0.15s ease',
              }}
              className="hover:border-blue-500 hover:bg-blue-50"
            >
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#0284c7', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '14px' }}>
                1
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a' }}>Single parameter</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Eg. HB, TLC, Serum Creatinine, Fasting Blood Sugar</div>
              </div>
              <ChevronRight size={18} color="#94a3b8" />
            </div>

            {/* Type 2: Multiple Parameters */}
            <div
              onClick={() => {
                setSelectedNewType('Multi parameter');
                setTestModalMode('create_form');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                padding: '14px 16px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                cursor: 'pointer',
                backgroundColor: '#ffffff',
                transition: 'all 0.15s ease',
              }}
              className="hover:border-blue-500 hover:bg-blue-50"
            >
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#0284c7', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '14px' }}>
                2
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a' }}>Multiple parameters</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Eg. DLC, Blood group, Widal, Lipid Profile</div>
              </div>
              <ChevronRight size={18} color="#94a3b8" />
            </div>

            {/* Type 3: Multiple Nested Parameters */}
            <div
              onClick={() => {
                setSelectedNewType('Multiple nested parameters');
                setTestModalMode('create_form');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                padding: '14px 16px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                cursor: 'pointer',
                backgroundColor: '#ffffff',
                transition: 'all 0.15s ease',
              }}
              className="hover:border-blue-500 hover:bg-blue-50"
            >
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#0284c7', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '14px' }}>
                3
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a' }}>Multiple nested parameters</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Eg. Urine routine (Physical, Chemical, Microscopic), Semen Examination</div>
              </div>
              <ChevronRight size={18} color="#94a3b8" />
            </div>

            {/* Type 4: Document */}
            <div
              onClick={() => {
                setSelectedNewType('Document');
                setTestModalMode('create_form');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                padding: '14px 16px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                cursor: 'pointer',
                backgroundColor: '#ffffff',
                transition: 'all 0.15s ease',
              }}
              className="hover:border-blue-500 hover:bg-blue-50"
            >
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#0284c7', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '14px' }}>
                4
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a' }}>Document</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Eg. FNAC, Peripheral Blood Smear, Histopathology, Culture & Sensitivity reports</div>
              </div>
              <ChevronRight size={18} color="#94a3b8" />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsTestModalOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      );
    }

    return (
      <>
      <Modal
        isOpen={isTestModalOpen}
        onClose={() => setIsTestModalOpen(false)}
        title={testModalMode === 'edit' ? `Edit Test: ${activeTest?.name}` : `New Test (${selectedNewType})`}
        size="lg"
      >
        <form onSubmit={handleSaveTest} style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '75vh', overflowY: 'auto', paddingRight: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#475569', paddingBottom: '6px', borderBottom: '1px solid #f1f5f9' }}>
            <AlertCircle size={14} color="#64748b" />
            <span>
              {selectedNewType === 'Document'
                ? 'This test will be added to the ratelist automatically.'
                : 'Ratelist entry will be created for this test automatically.'}
            </span>
          </div>
          {/* Row 1: Name + Short name */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                Test Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Hemoglobin"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="input-control"
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                Short Name / Code
              </label>
              <input
                type="text"
                placeholder="e.g. Hb"
                value={formShortName}
                onChange={(e) => setFormShortName(e.target.value)}
                className="input-control"
              />
            </div>
          </div>

          {/* Row 2: Category (+ Template for Multiple nested parameters) */}
          {(() => {
            const isMulti = selectedNewType === 'Multi parameter';
            const isNested = selectedNewType === 'Multiple nested parameters' || selectedNewType === 'Multi parameter nested';
            const isDocument = selectedNewType === 'Document';
            const isMultiOrNested = isMulti || isNested;
            return (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: isNested ? '1fr 1fr' : '1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
                      Category <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      className="select-control"
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                      style={{ maxWidth: isNested ? undefined : '320px' }}
                    >
                      {categories.filter((c) => c !== 'All').map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  {isNested && (
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
                        Template
                      </label>
                      <select
                        className="select-control"
                        value={formTemplate}
                        onChange={(e) => setFormTemplate(e.target.value)}
                      >
                        <option value="default">default</option>
                        <option value="Tabular">Tabular</option>
                        <option value="Grouped">Grouped</option>
                      </select>
                    </div>
                  )}
                </div>

                {!isMultiOrNested && !isDocument && (
                  <>
                    {/* Row 3: Unit (+ Add new) + Input type */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div ref={unitDropdownRef} style={{ position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                  Unit
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setNewUnitValue('');
                    setIsAddUnitModalOpen(true);
                    setIsUnitDropdownOpen(false);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#2563eb',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  + Add new
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUnitSearchQuery('');
                  setIsUnitDropdownOpen((prev) => !prev);
                }}
                className="select-control"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  textAlign: 'left',
                  backgroundColor: '#ffffff',
                  color: formUnit ? '#0f172a' : '#64748b',
                  cursor: 'pointer',
                }}
              >
                <span>{formUnit || 'Select unit'}</span>
                <ChevronsUpDown size={14} color="#64748b" />
              </button>
              {isUnitDropdownOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    marginTop: '4px',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)',
                    zIndex: 50,
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ padding: '6px', borderBottom: '1px solid #e2e8f0' }}>
                    <input
                      type="text"
                      autoFocus
                      placeholder="Search unit..."
                      value={unitSearchQuery}
                      onChange={(e) => setUnitSearchQuery(e.target.value)}
                      className="input-control"
                      style={{ height: '30px', fontSize: '12px' }}
                    />
                  </div>
                  <div style={{ maxHeight: '190px', overflowY: 'auto' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setFormUnit('');
                        setIsUnitDropdownOpen(false);
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '8px 12px',
                        border: 'none',
                        backgroundColor: !formUnit ? '#f1f5f9' : '#ffffff',
                        color: '#64748b',
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      Select unit
                    </button>
                    {unitOptions
                      .filter((u) => u.toLowerCase().includes(unitSearchQuery.trim().toLowerCase()))
                      .sort((a, b) => a.localeCompare(b))
                      .map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => {
                            setFormUnit(u);
                            setIsUnitDropdownOpen(false);
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '8px 12px',
                            border: 'none',
                            backgroundColor: formUnit === u ? '#eff6ff' : '#ffffff',
                            color: formUnit === u ? '#1d4ed8' : '#0f172a',
                            fontWeight: formUnit === u ? 600 : 400,
                            fontSize: '13px',
                            cursor: 'pointer',
                          }}
                        >
                          {u}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
                Input type
              </label>
              <select
                className="select-control"
                value={formInputType}
                onChange={(e) => setFormInputType(e.target.value as any)}
              >
                <option value="Single Line">Single Line</option>
                <option value="Numeric">Numeric</option>
                <option value="Paragraph">Paragraph</option>
                <option value="Dropdown / Select">Dropdown / Select</option>
              </select>
            </div>
          </div>

          {/* Row 4: Default result + Optional */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
              Default result
            </label>
            <textarea
              rows={2}
              placeholder="Optional default result value..."
              value={formDefaultResult}
              onChange={(e) => setFormDefaultResult(e.target.value)}
              className="input-control"
              style={{ fontSize: '13px' }}
            />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#475569', marginTop: '8px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={formIsOptional}
                onChange={(e) => setFormIsOptional(e.target.checked)}
              />
              <span>Optional</span>
            </label>
          </div>
                  </>
                )}

          {/* Row 5: Price */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
              Price (₹)
            </label>
            <input
              type="number"
              placeholder="e.g. 50"
              value={formPrice}
              onChange={(e) => setFormPrice(e.target.value)}
              className="input-control"
              style={{ maxWidth: '320px' }}
            />
          </div>

          {isDocument && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formDisplayNameInReport}
                  onChange={(e) => setFormDisplayNameInReport(e.target.checked)}
                />
                <span>Display test name in report</span>
              </label>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>Default result</label>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>Use <kbd style={{ padding: '1px 4px', border: '1px solid #cbd5e1', borderRadius: '3px', background: '#f8fafc', fontSize: '10px' }}>Shift</kbd> + <kbd style={{ padding: '1px 4px', border: '1px solid #cbd5e1', borderRadius: '3px', background: '#f8fafc', fontSize: '10px' }}>Enter</kbd> key to go to new line.</span>
                </div>
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', padding: '6px 8px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <button
                      type="button"
                      title="Clear formatting"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('removeFormat');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', cursor: 'pointer', color: '#334155' }}
                    >
                      T<sub>x</sub>
                    </button>
                    <button
                      type="button"
                      title="Insert Table"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('insertHTML', false, '<table style="border-collapse:collapse;width:100%;margin:8px 0;" border="1"><tbody><tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Header 1</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">Header 2</td></tr><tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Value 1</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">Value 2</td></tr></tbody></table>');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', cursor: 'pointer', color: '#334155' }}
                    >
                      Table
                    </button>
                    <button
                      type="button"
                      title="Bold"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('bold');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', fontWeight: 700, cursor: 'pointer', color: '#334155' }}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      title="Italic"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('italic');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', fontStyle: 'italic', cursor: 'pointer', color: '#334155' }}
                    >
                      I
                    </button>
                    <button
                      type="button"
                      title="Underline"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('underline');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', textDecoration: 'underline', cursor: 'pointer', color: '#334155' }}
                    >
                      U
                    </button>
                    <button
                      type="button"
                      title="Bulleted List"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('insertUnorderedList');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', cursor: 'pointer', color: '#334155' }}
                    >
                      • List
                    </button>
                    <button
                      type="button"
                      title="Numbered List"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('insertOrderedList');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', cursor: 'pointer', color: '#334155' }}
                    >
                      1. List
                    </button>
                    <button
                      type="button"
                      title="Undo"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('undo');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', cursor: 'pointer', color: '#334155' }}
                    >
                      ↺
                    </button>
                    <button
                      type="button"
                      title="Redo"
                      onClick={() => {
                        if (!docEditorRef.current) return;
                        docEditorRef.current.focus();
                        document.execCommand('redo');
                        setFormDefaultResult(docEditorRef.current.innerHTML);
                      }}
                      style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: '4px', background: '#ffffff', fontSize: '12px', cursor: 'pointer', color: '#334155' }}
                    >
                      ↻
                    </button>
                  </div>
                  <div
                    ref={docEditorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => setFormDefaultResult(e.currentTarget.innerHTML)}
                    style={{
                      minHeight: '160px',
                      padding: '12px',
                      fontSize: '13px',
                      lineHeight: 1.6,
                      color: '#0f172a',
                      outline: 'none',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', fontSize: '11px', color: '#64748b' }}>
                  <AlertCircle size={13} color="#64748b" />
                  <span>Changes to default result will only reflect in new reports, not modified reports.</span>
                </div>
              </div>
            </div>
          )}

          {/* Multi Parameter / Multiple Nested Parameters Builder */}
          {isMultiOrNested && (
            <div style={{ marginTop: '4px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '10px' }}>
                Parameters
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {formParameters.map((fp, idx) => (
                  <div
                    key={fp.id}
                    style={{
                      backgroundColor: fp.isRemoved ? '#fef2f2' : '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                      padding: '10px 12px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (formParameters.length > 1) {
                          setFormParameters((prev) => prev.filter((_, i) => i !== idx));
                        } else {
                          setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, isRemoved: !item.isRemoved } : item)));
                        }
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                        marginBottom: '8px',
                      }}
                    >
                      − Remove
                    </button>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isNested
                          ? '70px 1.2fr 125px 120px 1fr 1.2fr 80px'
                          : '70px 1.4fr 130px 125px 1.4fr 80px',
                        gap: '8px',
                        alignItems: 'start',
                      }}
                    >
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '3px' }}>
                          <span style={{ color: '#ef4444' }}>* </span>Order
                        </label>
                        <NumericInput
                          type="number"
                          value={fp.order}
                          onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, order: Number(e.target.value) } : item)))}
                          className="input-control"
                          style={{ height: '32px', fontSize: '12px' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '3px' }}>
                          <span style={{ color: '#ef4444' }}>* </span>Name
                        </label>
                        <input
                          type="text"
                          placeholder="Parameter name"
                          value={fp.name}
                          onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))}
                          className="input-control"
                          style={{ height: '32px', fontSize: '12px' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '3px' }}>
                          Unit
                        </label>
                        <select
                          value={fp.unit}
                          onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, unit: e.target.value } : item)))}
                          className="select-control"
                          style={{ height: '32px', fontSize: '12px' }}
                        >
                          <option value="">Select unit</option>
                          {unitOptions.slice().sort((a, b) => a.localeCompare(b)).map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveUnitTargetIdx(idx);
                            setNewUnitValue('');
                            setIsAddUnitModalOpen(true);
                          }}
                          style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: '2px 0 0' }}
                        >
                          + Add new
                        </button>
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '3px' }}>
                          <span style={{ color: '#ef4444' }}>* </span>Input type
                        </label>
                        <select
                          value={fp.inputType}
                          onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, inputType: e.target.value } : item)))}
                          className="select-control"
                          style={{ height: '32px', fontSize: '12px' }}
                        >
                          <option value="Single Line">Single Line</option>
                          <option value="Numeric">Numeric</option>
                          <option value="Paragraph">Paragraph</option>
                          <option value="Dropdown / Select">Dropdown / Select</option>
                        </select>
                      </div>
                      {isNested && (
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '3px' }}>
                            <span style={{ color: '#ef4444' }}>* </span>Group By
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Physical"
                            value={fp.groupBy || ''}
                            onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, groupBy: e.target.value } : item)))}
                            className="input-control"
                            style={{ height: '32px', fontSize: '12px' }}
                          />
                        </div>
                      )}
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '3px' }}>
                          Default result
                        </label>
                        <textarea
                          rows={1}
                          value={fp.defaultResult}
                          onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, defaultResult: e.target.value } : item)))}
                          className="input-control"
                          style={{ minHeight: '32px', fontSize: '12px', padding: '5px 8px' }}
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '14px', fontSize: '11px', color: '#475569' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={fp.isOptional}
                            onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, isOptional: e.target.checked } : item)))}
                          />
                          <span>Optional</span>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(fp.isRemoved)}
                            onChange={(e) => setFormParameters((prev) => prev.map((item, i) => (i === idx ? { ...item, isRemoved: e.target.checked } : item)))}
                          />
                          <span>Removed</span>
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  setFormParameters((prev) => [
                    ...prev,
                    {
                      id: `p_${Date.now()}`,
                      order: prev.length + 1,
                      name: '',
                      unit: '',
                      inputType: 'Single Line',
                      groupBy: '',
                      defaultResult: '',
                      isOptional: false,
                      isRemoved: false,
                    },
                  ])
                }
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#2563eb',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '8px 0 0',
                }}
              >
                + Add more parameters
              </button>
            </div>
          )}
              </>
            );
          })()}

          {/* More details | Format options Tabs (hidden for Document) */}
          {selectedNewType !== 'Document' && (
          <>
          <div style={{ borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '20px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={() => setModalDetailsTab('more_details')}
              style={{
                background: 'none',
                border: 'none',
                borderBottom: modalDetailsTab === 'more_details' ? '2px solid #2563eb' : '2px solid transparent',
                padding: '8px 2px',
                fontSize: '13px',
                fontWeight: modalDetailsTab === 'more_details' ? 700 : 500,
                color: modalDetailsTab === 'more_details' ? '#2563eb' : '#475569',
                cursor: 'pointer',
              }}
            >
              More details
            </button>
            <button
              type="button"
              onClick={() => setModalDetailsTab('format_options')}
              style={{
                background: 'none',
                border: 'none',
                borderBottom: modalDetailsTab === 'format_options' ? '2px solid #2563eb' : '2px solid transparent',
                padding: '8px 2px',
                fontSize: '13px',
                fontWeight: modalDetailsTab === 'format_options' ? 700 : 500,
                color: modalDetailsTab === 'format_options' ? '#2563eb' : '#475569',
                cursor: 'pointer',
              }}
            >
              Format options
            </button>
          </div>

          {modalDetailsTab === 'more_details' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Method + Instrument */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>Method</label>
                  <input
                    type="text"
                    placeholder="e.g. Cyanmethemoglobin, Westergren"
                    value={formMethod}
                    onChange={(e) => setFormMethod(e.target.value)}
                    className="input-control"
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>Instrument</label>
                  <input
                    type="text"
                    placeholder="e.g. Mindray BC-5000, Erba Chem 5x"
                    value={formInstrument}
                    onChange={(e) => setFormInstrument(e.target.value)}
                    className="input-control"
                  />
                </div>
              </div>

              {/* Copy from Library Banner */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '8px 12px', borderRadius: '6px', background: '#fdf2f8', border: '1px solid #fbcfe8', fontSize: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#475569' }}>
                  <span>You can now copy interpretations from <strong style={{ color: '#2563eb' }}>Library</strong> to update.</span>
                  <span style={{ padding: '1px 6px', borderRadius: '999px', background: '#fbcfe8', color: '#db2777', fontWeight: 700, fontSize: '10px' }}>NEW</span>
                </div>
                <select
                  aria-label="Copy interpretation from library"
                  defaultValue=""
                  onChange={(e) => {
                    const all = [...PANELS_LIBRARY_DATA, ...TESTS_LIBRARY_DATA];
                    const found = all.find((x) => x.id === e.target.value);
                    if (found) setFormInterpretation(found.rawText || found.htmlContent || '');
                  }}
                  className="select-control"
                  style={{ maxWidth: '240px', height: '28px', fontSize: '12px' }}
                >
                  <option value="">Copy from Library…</option>
                  {[...PANELS_LIBRARY_DATA, ...TESTS_LIBRARY_DATA].map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>

              {/* Interpretation */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>Interpretation</label>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>Use Shift + Enter key to go to new line.</span>
                </div>
                <RichInterpretationEditor
                  initialValue={formInterpretation}
                  onChange={(html) => setFormInterpretation(html)}
                  minHeight="190px"
                  placeholder="Enter clinical interpretation, physiological basis, and significance..."
                />
              </div>

              {/* View notes | View comments toggle pills */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowModalNotes((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '5px 12px',
                    borderRadius: '999px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: showModalNotes ? '#eff6ff' : '#ffffff',
                    color: showModalNotes ? '#1d4ed8' : '#334155',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Eye size={13} />
                  <span>View notes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowModalComments((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '5px 12px',
                    borderRadius: '999px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: showModalComments ? '#eff6ff' : '#ffffff',
                    color: showModalComments ? '#1d4ed8' : '#334155',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Eye size={13} />
                  <span>View comments</span>
                </button>
              </div>

              {showModalNotes && (
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>Notes</label>
                  <textarea
                    rows={3}
                    placeholder="Internal lab notes / specimen instructions..."
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="input-control"
                    style={{ fontSize: '12px' }}
                  />
                </div>
              )}

              {showModalComments && (
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>Comments</label>
                  <textarea
                    rows={3}
                    placeholder="Methodology comments, interferences, standardization..."
                    value={formComments}
                    onChange={(e) => setFormComments(e.target.value)}
                    className="input-control"
                    style={{ fontSize: '12px' }}
                  />
                </div>
              )}
            </div>
          ) : (
            /* Format options tab */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '8px 0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formAlwaysBold}
                  onChange={(e) => setFormAlwaysBold(e.target.checked)}
                />
                <span>Always bold in report</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formPrintLineAfter}
                  onChange={(e) => setFormPrintLineAfter(e.target.checked)}
                />
                <span>Print line after test</span>
              </label>
            </div>
          )}
          </>
          )}

          {/* Footer actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsTestModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" style={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}>
              {testModalMode === 'edit' ? 'Save Changes' : 'Create Test'}
            </button>
          </div>
        </form>
      </Modal>
      {isAddUnitModalOpen && (
        <Modal
          isOpen={isAddUnitModalOpen}
          onClose={() => setIsAddUnitModalOpen(false)}
          title="Add new unit"
          size="sm"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const trimmed = newUnitValue.trim();
              if (!trimmed) return;
              try {
                await mastersApi.createUnit(trimmed);
              } catch {
                // keep local option if already exists
              }
              if (!unitOptions.includes(trimmed)) {
                const updated = [...unitOptions, trimmed];
                setUnitOptions(updated);
                try {
                  localStorage.setItem('lab_custom_units', JSON.stringify(updated));
                } catch {}
              }
              if (activeUnitTargetIdx !== null) {
                setFormParameters((prev) => prev.map((item, i) => (i === activeUnitTargetIdx ? { ...item, unit: trimmed } : item)));
                setActiveUnitTargetIdx(null);
              } else {
                setFormUnit(trimmed);
              }
              setNewUnitValue('');
              setIsAddUnitModalOpen(false);
            }}
          >
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#334155', marginBottom: '6px' }}>
                <span style={{ color: '#ef4444' }}>* </span>Unit
              </label>
              <input
                type="text"
                autoFocus
                required
                value={newUnitValue}
                onChange={(e) => setNewUnitValue(e.target.value)}
                placeholder="e.g. mg/dL, IU/L, cumm"
                className="input-control"
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-start', gap: '10px' }}>
              <button type="submit" className="btn btn-primary" style={{ backgroundColor: '#0284c7', borderColor: '#0284c7' }}>
                Save
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setIsAddUnitModalOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
    );
  }
};
