import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Card } from '../../components/atoms/Card';
import { Input, NumericInput } from '../../components/atoms/Input';
import { Select } from '../../components/atoms/Select';
import { Button } from '../../components/atoms/Button';
import { PillGroup } from '../../components/atoms/PillGroup';
import { Modal } from '../../components/atoms/Modal';
import { DoctorModal, DoctorData } from '../../components/organisms/modals/DoctorModal';
import { ConfirmationModal } from '../../components/organisms/modals/ConfirmationModal';
import {
  Trash2,
  Plus,
  Printer,
  FileSignature,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Loader2,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { Gender, AgeUnit, NamePrefix } from '../../types/patient.types';
import { SelectedInvestigation } from '../../types/test.types';
import { casesApi, mastersApi, doctorApi, patientApi, settingsApi } from '../../services/api';

export interface NewBillPageProps {
  editCaseId?: string;
  onSaveAndEnterResults: () => void;
  onSaveAndPrintBill: () => void;
}

interface CatalogEntry {
  key: string;
  id: string;
  itemType: 'test' | 'panel' | 'package';
  code: string;
  name: string;
  department: string;
  specimen: string;
  rate: number;
  outsourceRate: number | null;
  deliveryTime: string;
}

const FEMALE_PREFIXES = new Set([
  'Mrs.', 'Mrs', 'Smt.', 'Smt', 'Kumari', 'Miss.', 'Miss', 'Ms.', 'Ms',
  'Miss./Mrs.', 'Selvi', 'Wife of', 'Mother of', 'Daughter of', 'Sister',
]);

const MALE_PREFIXES = new Set([
  'Mr.', 'Mr', 'Shri.', 'Shri', 'Sri', 'Master', 'Mohd.', 'Son of', 'Father',
]);

const PREFIX_OPTIONS = [
  'Mr.', 'Mrs.', 'Smt.', 'Kumari', 'Shri.', 'Miss.', 'Master', 'Mohd.',
  'Baby', 'Baby of', 'Wife of', 'Mother of', 'Son of', 'Daughter of',
  'Ms.', 'Miss./Mrs.', 'Selvi', 'Sk.', 'PROF', 'Dr.', 'Child', 'Md.', 'Mx.',
].map((p) => ({ label: p, value: p }));

const MODALITIES = [
  { label: 'LAB', value: 'LAB' },
  { label: 'OUTSOURCE LAB', value: 'OUTSOURCE LAB' },
  { label: 'USG', value: 'USG' },
  { label: 'DIGITAL XRAY', value: 'DIGITAL XRAY' },
  { label: 'XRAY', value: 'XRAY' },
  { label: 'ECG', value: 'ECG' },
  { label: 'CT SCAN', value: 'CT SCAN' },
  { label: 'MRI', value: 'MRI' },
  { label: 'EPS', value: 'EPS' },
  { label: 'OPG', value: 'OPG' },
  { label: 'CARDIOLOGY', value: 'CARDIOLOGY' },
  { label: 'EEG', value: 'EEG' },
  { label: 'MAMMOGRAPHY', value: 'MAMMOGRAPHY' },
];

export const NewBillPage: React.FC<NewBillPageProps> = ({
  editCaseId,
  onSaveAndEnterResults,
  onSaveAndPrintBill,
}) => {
  // Top bar metadata
  const [lastRegNo, setLastRegNo] = useState<string>('');
  const [editingBillNumber, setEditingBillNumber] = useState<string>('');

  // Patient Demographics State
  const [selectedPatientId, setSelectedPatientId] = useState<string | undefined>(undefined);
  const [prefix, setPrefix] = useState<NamePrefix>('Mr.' as NamePrefix);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [ageYears, setAgeYears] = useState<number | string>('');
  const [ageMonths, setAgeMonths] = useState<number | string>(0);
  const [ageDays, setAgeDays] = useState<number | string>(0);
  const [age, setAge] = useState<number>(0);
  const [ageUnit, setAgeUnit] = useState<AgeUnit>('Years');
  const [gender, setGender] = useState<Gender>('Male');
  const [mobile, setMobile] = useState('');
  const [uhid, setUhid] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [patientHistory, setPatientHistory] = useState('');
  const [onlineReportRequested, setOnlineReportRequested] = useState(false);

  // Expandable Optional Patient Fields
  const [showEmail, setShowEmail] = useState(false);
  const [showAddress, setShowAddress] = useState(false);
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showSampleCollectedAt, setShowSampleCollectedAt] = useState(false);

  // Patient Lookup State
  const [patientMatches, setPatientMatches] = useState<any[]>([]);
  const [isSearchingPatients, setIsSearchingPatients] = useState(false);

  // Referral & Case Details State
  const [doctorId, setDoctorId] = useState('doc-self');
  const [doctorsList, setDoctorsList] = useState<{ label: string; value: string }[]>([
    { label: 'Self Referral / Walk-in Patient', value: 'doc-self' },
  ]);
  const [modality, setModality] = useState<string>('LAB');
  const [branchId, setBranchId] = useState('main');
  const [collectionAgent, setCollectionAgent] = useState('');
  const [agentsList, setAgentsList] = useState<{ label: string; value: string }[]>([
    { label: 'None / Direct Walk-in', value: '' },
  ]);
  const [sampleCollectedAt, setSampleCollectedAt] = useState('');
  const [collectionTime, setCollectionTime] = useState(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  });
  const [isUrgent, setIsUrgent] = useState(false);

  // Catalog (Tests + Panels + Packages) & Searchable Picker
  const [catalogEntries, setCatalogEntries] = useState<CatalogEntry[]>([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [investigationSearch, setInvestigationSearch] = useState('');
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const investigationInputRef = useRef<HTMLInputElement>(null);

  // Selected Investigations List
  const [selectedTests, setSelectedTests] = useState<SelectedInvestigation[]>([]);

  // Financial Calculations State
  const [discountType, setDiscountType] = useState<'₹' | '%'>('₹');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [discountReason, setDiscountReason] = useState('None');
  const [collectionCharge, setCollectionCharge] = useState<number>(0);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [isPaidManuallyEdited, setIsPaidManuallyEdited] = useState(false);
  const [allowDue, setAllowDue] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Card' | 'Insurance' | 'Cheque' | 'NEFT'>('Cash');
  const [remarks, setRemarks] = useState('');
  const [sendSms, setSendSms] = useState(true);
  const [sendWhatsapp, setSendWhatsapp] = useState(true);

  // Settings Modal (Default Discount Type)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [defaultDiscountType, setDefaultDiscountType] = useState<string>(() =>
    localStorage.getItem('labsmart_default_discount_type') || 'Centre discount'
  );

  // Modals & Feedback
  const [isDoctorModalOpen, setIsDoctorModalOpen] = useState(false);
  const [isAgentModalOpen, setIsAgentModalOpen] = useState(false);
  const [agentModalMode, setAgentModalMode] = useState<'create' | 'edit'>('create');
  const [isAddLabTestInfoOpen, setIsAddLabTestInfoOpen] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [isOutsourceEnabled, setIsOutsourceEnabled] = useState(false);
  const [outsourceSearch, setOutsourceSearch] = useState('');
  const [isOutsourcePickerOpen, setIsOutsourcePickerOpen] = useState(false);
  const outsourcePickerRef = useRef<HTMLDivElement>(null);
  const [testToDelete, setTestToDelete] = useState<SelectedInvestigation | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [isSaving, setIsSaving] = useState(false);
  const [useUhidEnabled, setUseUhidEnabled] = useState(true);
  const [uhidLookupLoading, setUhidLookupLoading] = useState(false);
  const [uhidSuggestions, setUhidSuggestions] = useState<any[]>([]);
  const [isUhidDropdownOpen, setIsUhidDropdownOpen] = useState(false);
  const uhidPickerRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToastType(type);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Close investigation dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsPickerOpen(false);
      }
      if (uhidPickerRef.current && !uhidPickerRef.current.contains(e.target as Node)) {
        setIsUhidDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced UHID suggestions as user types
  useEffect(() => {
    if (!useUhidEnabled || selectedPatientId) {
      setUhidSuggestions([]);
      setIsUhidDropdownOpen(false);
      return;
    }
    const q = uhid.trim();
    if (q.length < 2) {
      setUhidSuggestions([]);
      setIsUhidDropdownOpen(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await patientApi.listPatients({ search: q, limit: 8 });
        if (cancelled) return;
        const rows = res?.data?.patients || res?.data || [];
        const lower = q.toLowerCase();
        const matches = Array.isArray(rows)
          ? rows.filter((p: any) => String(p.uhid || '').toLowerCase().includes(lower))
          : [];
        setUhidSuggestions(matches);
        setIsUhidDropdownOpen(matches.length > 0);
      } catch {
        if (!cancelled) {
          setUhidSuggestions([]);
          setIsUhidDropdownOpen(false);
        }
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [uhid, useUhidEnabled, selectedPatientId]);

  // Load returning patient from localStorage if navigated from PatientsPage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('labsmart_selected_patient');
      if (stored) {
        const p = JSON.parse(stored);
        applySelectedPatient(p);
        localStorage.removeItem('labsmart_selected_patient');
      }
    } catch (e) {
      console.error('Failed to parse preselected patient', e);
    }
  }, []);

  // Load existing case when modifying a bill
  useEffect(() => {
    if (!editCaseId) return;
    let cancelled = false;
    const loadExistingBill = async () => {
      try {
        const res = await casesApi.getCaseById(editCaseId);
        if (cancelled || !res?.success || !res.data) return;
        const c = res.data;
        setEditingBillNumber(c.billNumber || '');
        if (c.patient) applySelectedPatient(c.patient);
        if (c.doctorId) setDoctorId(c.doctorId);
        if (c.agentId) setCollectionAgent(c.agentId);
        if (c.modality) setModality(c.modality);
        setIsUrgent(Boolean(c.isUrgent));
        if (c.notes) setRemarks(c.notes);
        if (Array.isArray(c.items)) {
          setSelectedTests(
            c.items.map((item: any) => {
              const itemType = item.testId
                ? 'test'
                : item.specimen === 'Multiple Specimens'
                  ? 'package'
                  : item.specimen === 'Blood / Panel'
                    ? 'panel'
                    : 'test';
              return {
                testId: item.testId || item.testName || item.testCode,
                itemType,
                code: item.testCode || '',
                name: item.testName || '',
                department: item.department || 'Pathology',
                rate: Number(item.rate) || 0,
                discount: Number(item.discount) || 0,
                netRate: Number(item.netAmount) ?? Math.max(0, (Number(item.rate) || 0) - (Number(item.discount) || 0)),
                specimen: item.specimen || '',
                deliveryTime: item.deliveryTime || '',
              };
            })
          );
        }
        const totalItemDisc = Array.isArray(c.items) ? c.items.reduce((s: number, it: any) => s + (Number(it.discount) || 0), 0) : 0;
        const overallDisc = Math.max(0, (Number(c.discountAmount) || 0) - totalItemDisc);
        setDiscountType('₹');
        setDiscountValue(overallDisc);
        setPaidAmount(Number(c.paidAmount) || 0);
        setIsPaidManuallyEdited(true);
        if ((Number(c.balanceDue) || 0) > 0) setAllowDue(true);
      } catch (err) {
        console.error('Failed to load bill for modification:', err);
        showToast('Could not load bill details for modification.', 'error');
      }
    };
    loadExistingBill();
    return () => {
      cancelled = true;
    };
  }, [editCaseId]);

  const applySelectedPatient = (p: any) => {
    if (p.id) setSelectedPatientId(p.id);
    const full = String(p.fullName || p.name || '').trim();
    const parts = full.split(/\s+/);
    setFirstName(parts[0] || '');
    setLastName(parts.slice(1).join(' '));
    if (p.prefix) setPrefix(p.prefix);
    const unit = String(p.ageUnit || 'Years').toLowerCase();
    const recordedAge = Number(p.age) || 0;
    const hasComponents = Number(p.ageYears) > 0 || Number(p.ageMonths) > 0 || Number(p.ageDays) > 0;
    setAgeYears(hasComponents ? Number(p.ageYears) || 0 : unit.startsWith('year') ? recordedAge : 0);
    setAgeMonths(hasComponents ? Number(p.ageMonths) || 0 : unit.startsWith('month') ? recordedAge : 0);
    setAgeDays(hasComponents ? Number(p.ageDays) || 0 : unit.startsWith('day') ? recordedAge : 0);
    setAge(recordedAge);
    setAgeUnit(unit.startsWith('month') ? 'Months' : unit.startsWith('day') ? 'Days' : 'Years');
    if (p.gender) {
      const g = String(p.gender).toLowerCase();
      if (g.startsWith('m')) setGender('Male');
      else if (g.startsWith('f')) setGender('Female');
      else setGender('Other');
    }
    if (p.phone || p.mobile) setMobile(String(p.phone || p.mobile).replace(/^\+91/, ''));
    if (p.uhid) setUhid(p.uhid);
    if (p.email) { setEmail(p.email); setShowEmail(true); }
    if (p.address) { setAddress(p.address); setShowAddress(true); }
    if (p.aadhaar) { setAadhaar(p.aadhaar); setShowAadhaar(true); }
    if (p.medicalHistory) { setPatientHistory(p.medicalHistory); setShowHistory(true); }
    showToast(`Loaded patient: ${full}${p.uhid ? ` (${p.uhid})` : ''}`);
    setPatientMatches([]);
  };

  // Load Masters: Doctors, Agents, Tests, Panels, Packages, Latest Reg No.
  useEffect(() => {
    const loadMasters = async () => {
      setIsCatalogLoading(true);
      setCatalogError(null);
      try {
        const [docsRes, agentsRes, testsRes, panelsRes, pkgsRes, casesRes] = await Promise.all([
          doctorApi.listDoctors().catch(() => ({ success: false, data: [] })),
          mastersApi.listAgents().catch(() => ({ success: false, data: [] })),
          mastersApi.listTests({ limit: 500 }).catch(() => ({ success: false, data: [] })),
          mastersApi.listPanels().catch(() => ({ success: false, data: [] })),
          mastersApi.listPackages().catch(() => ({ success: false, data: [] })),
          casesApi.listCases({ limit: 1 }).catch(() => ({ success: false, data: { cases: [] } })),
        ]);

        if (!testsRes.success || !Array.isArray(testsRes.data)) {
          throw new Error('Tests could not be loaded from the test database.');
        }
        if (!panelsRes.success || !Array.isArray(panelsRes.data)) {
          throw new Error('Panels could not be loaded from the test database.');
        }
        if (!pkgsRes.success || !Array.isArray(pkgsRes.data)) {
          throw new Error('Packages could not be loaded from the test database.');
        }

        if (casesRes?.success && casesRes?.data?.cases?.[0]?.billNumber) {
          setLastRegNo(casesRes.data.cases[0].billNumber);
        }

        if (docsRes.success && Array.isArray(docsRes.data) && docsRes.data.length > 0) {
          const mappedDocs = docsRes.data.map((d: any) => ({
            label: `${d.name}${d.degree ? `, ${d.degree}` : ''} (${d.specialty})`,
            value: d.id,
          }));
          const uniqueDocs = [...new Map<string, { label: string; value: string }>(mappedDocs.map((d: { label: string; value: string }) => [d.value, d])).values()];
          setDoctorsList(uniqueDocs);
          setDoctorId(current => uniqueDocs.some(d => d.value === current) ? current : '');
        }

        if (agentsRes.success && Array.isArray(agentsRes.data)) {
          const mappedAgents = agentsRes.data.map((a: any) => ({
            label: `${a.name}${a.zone ? ` (${a.zone})` : ''}`,
            value: a.id,
          }));
          setAgentsList([{ label: 'None / Direct Walk-in', value: '' }, ...mappedAgents]);
        }

        const merged: CatalogEntry[] = [];
        testsRes.data.filter((t: any) => t.isActiveInRatelist !== false).forEach((t: any) => {
          merged.push({
            key: `test:${t.id || t.code}`,
            id: t.id || t.code,
            itemType: 'test',
            code: t.code || t.id,
            name: t.name,
            department: t.department || t.category || 'Pathology',
            specimen: t.specimen || 'Serum',
            rate: Number(t.rate),
              outsourceRate: t.b2bRate === null || t.b2bRate === undefined ? null : Number(t.b2bRate),
            deliveryTime: `Within ${t.tatHours || 4}h`,
          });
        });

        panelsRes.data.forEach((p: any) => {
          merged.push({
            key: `panel:${p.id}`,
            id: p.id,
            itemType: 'panel',
            code: p.name,
            name: p.name,
            department: p.category || 'Panel',
            specimen: 'Panel Group',
            rate: Number(p.panelPrice),
            outsourceRate: null,
            deliveryTime: 'Within 6h',
          });
        });

        pkgsRes.data.filter((pkg: any) => pkg.isActive !== false && pkg.isInRatelist !== false).forEach((pkg: any) => {
          merged.push({
            key: `package:${pkg.id}`,
            id: pkg.id,
            itemType: 'package',
            code: pkg.code || pkg.id,
            name: pkg.name,
            department: 'Package',
            specimen: 'Package Bundle',
            rate: Number(pkg.packagePrice),
            outsourceRate: null,
            deliveryTime: 'Within 12h',
          });
        });

        setCatalogEntries(merged);
      } catch (err) {
        console.error('Failed to load masters for NewBillPage:', err);
        setCatalogEntries([]);
        setCatalogError(err instanceof Error ? err.message : 'The billing catalogue could not be loaded.');
      } finally {
        setIsCatalogLoading(false);
      }
    };

    loadMasters();
    // Load Use UHID setting
    settingsApi.getSettings().then((res) => {
      if (res?.success && res.data) {
        setUseUhidEnabled(res.data.useUhid !== false);
      }
    }).catch(() => {});
  }, []);

  const handleUhidLookup = async () => {
    const query = uhid.trim();
    if (!query) {
      showToast('Enter a UHID to look up.', 'error');
      return;
    }
    setUhidLookupLoading(true);
    try {
      const res = await patientApi.lookupByUhid(query);
      if (res?.success && res.data) {
        applySelectedPatient(res.data);
      } else {
        showToast('Patient not found.', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Patient not found.', 'error');
    } finally {
      setUhidLookupLoading(false);
    }
  };

  // Computed Totals
  const grossAmount = Math.round(selectedTests.reduce((acc, t) => acc + Math.max(0, t.rate - (t.discount || 0)), 0) * 100) / 100;
  const discountAmount = discountType === '₹' ? discountValue : Math.round(grossAmount * discountValue) / 100;
  const netPayable = Math.round(Math.max(0, grossAmount - discountAmount + (Number(collectionCharge) || 0)) * 100) / 100;
  const balanceDue = Math.round(Math.max(0, netPayable - paidAmount) * 100) / 100;

  // Auto-sync paidAmount to netPayable whenever tests/discount/collectionCharge change unless manually edited
  useEffect(() => {
    if (!isPaidManuallyEdited) {
      setPaidAmount(Math.round(netPayable * 100) / 100);
      setAllowDue(false);
    }
  }, [netPayable, isPaidManuallyEdited]);

  const handlePrefixChange = (val: string) => {
    setPrefix(val as NamePrefix);
    if (FEMALE_PREFIXES.has(val)) setGender('Female');
    else if (MALE_PREFIXES.has(val)) setGender('Male');
  };

  const lastAutoLoadedMobileRef = useRef('');

  useEffect(() => {
    const digits = mobile.replace(/\D/g, '').trim();
    if (digits.length < 5) {
      lastAutoLoadedMobileRef.current = '';
      setPatientMatches([]);
      return;
    }
    if (digits === lastAutoLoadedMobileRef.current) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearchingPatients(true);
      try {
        const res = await patientApi.listPatients({ search: digits, limit: 8 });
        if (cancelled) return;
        const rows = res?.data?.patients || [];
        if (digits.length === 10 && rows.length === 1) {
          lastAutoLoadedMobileRef.current = digits;
          applySelectedPatient(rows[0]);
        } else {
          setPatientMatches(rows);
        }
      } catch {
        if (!cancelled) setPatientMatches([]);
      } finally {
        if (!cancelled) setIsSearchingPatients(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mobile]);

  const isEntryForModality = (item: CatalogEntry, activeModality: string) => {
    if (item.itemType === 'panel' || item.itemType === 'package') {
      return activeModality === 'LAB';
    }
    const searchable = `${item.code} ${item.name} ${item.department}`.toUpperCase();
    const matches = (pattern: RegExp) => pattern.test(searchable);
    switch (activeModality) {
      case 'LAB':
        return !matches(/USG|ULTRASOUND|SONOGRAPHY|XRAY|X-RAY|RADIOGRAPH|CT SCAN|\bCT\b|\bMRI\b|\bECG\b|ELECTROCARDIOGRAM|\bEEG\b|MAMMOGRAPH|\bOPG\b|ORTHOPANTOMOGRAM/);
      case 'OUTSOURCE LAB':
        return item.itemType === 'test' && item.outsourceRate !== null;
      case 'USG':
        return matches(/USG|ULTRASOUND|SONOGRAPHY/);
      case 'DIGITAL XRAY':
      case 'XRAY':
        return matches(/XRAY|X-RAY|RADIOGRAPH/);
      case 'ECG':
        return matches(/\bECG\b|ELECTROCARDIOGRAM/);
      case 'CT SCAN':
        return matches(/CT SCAN|\bCT\b|COMPUTED TOMOGRAPH/);
      case 'MRI':
        return matches(/\bMRI\b|MAGNETIC RESONANCE/);
      case 'EPS':
        return matches(/\bEPS\b|ELECTROPHYSIOLOG/);
      case 'OPG':
        return matches(/\bOPG\b|ORTHOPANTOMOGRAM/);
      case 'CARDIOLOGY':
        return matches(/CARDIOLOGY|ECHOCARDIO|\bTMT\b|HOLTER/);
      case 'EEG':
        return matches(/\bEEG\b|ELECTROENCEPHALOGRAM/);
      case 'MAMMOGRAPHY':
        return matches(/MAMMOGRAPH|\bMAMMO\b/);
      default:
        return true;
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = investigationSearch.trim().toLowerCase();
    return catalogEntries.filter((entry) => {
      if (!isEntryForModality(entry, modality)) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.code.toLowerCase().includes(q) ||
        entry.department.toLowerCase().includes(q)
      );
    });
  }, [catalogEntries, modality, investigationSearch]);

  const handleAddCatalogEntry = (entry: CatalogEntry) => {
    if (selectedTests.some((t) => t.itemType === entry.itemType && t.testId === entry.id)) {
      showToast(`${entry.name} is already added`);
      return;
    }
    setSelectedTests((prev) => [
      ...prev,
      {
        testId: entry.id,
        itemType: entry.itemType,
        code: entry.code,
        name: entry.name,
        department: entry.department,
        specimen: entry.specimen,
        rate: modality === 'OUTSOURCE LAB' && entry.outsourceRate !== null ? entry.outsourceRate : entry.rate,
        discount: 0,
        netAmount: entry.rate,
        deliveryTime: entry.deliveryTime,
      },
    ]);
    setInvestigationSearch('');
    setIsPickerOpen(false);
    requestAnimationFrame(() => investigationInputRef.current?.focus());
    const selectedRate = modality === 'OUTSOURCE LAB' && entry.outsourceRate !== null ? entry.outsourceRate : entry.rate;
    showToast(`Added ${entry.name} (₹${selectedRate})`);
  };

  const handleSaveCase = async (nextAction: 'enter_results' | 'printable_bill') => {
    if (selectedTests.length === 0) {
      showToast('Please select at least one investigation, panel, or package');
      return;
    }
    const combinedName = `${firstName.trim()} ${lastName.trim()}`.trim();
    if (combinedName.length < 2) {
      showToast('Please enter patient first name');
      return;
    }
    const cleanMobile = mobile.trim();
    if (cleanMobile && !/^\d{10}$/.test(cleanMobile)) {
      showToast('Mobile number must be 10 digits (or leave blank)');
      return;
    }
    if (!doctorId) {
      showToast('Select the referring doctor.');
      return;
    }
    if (String(ageYears).trim() === '' && Number(ageMonths) === 0 && Number(ageDays) === 0) {
      showToast('Enter the patient age, including 0 years for a newborn.');
      return;
    }
    if (balanceDue > 0 && !allowDue) {
      showToast('Please click "Accept Due" or collect full payment');
      return;
    }

    setIsSaving(true);
    try {
      const parsedYears = Math.max(0, Math.min(130, Math.round(Number(ageYears) || 0)));
      const parsedMonths = Math.max(0, Math.min(11, Math.round(Number(ageMonths) || 0)));
      const parsedDays = Math.max(0, Math.min(31, Math.round(Number(ageDays) || 0)));
      let effectiveAge = Math.max(0, Math.min(130, Math.round(Number(age) || 0)));
      let effectiveUnit = ageUnit;
      if (parsedYears > 0) { effectiveAge = parsedYears; effectiveUnit = 'Years'; }
      else if (parsedMonths > 0) { effectiveAge = parsedMonths; effectiveUnit = 'Months'; }
      else if (parsedDays > 0) { effectiveAge = parsedDays; effectiveUnit = 'Days'; }

      const payload = {
        patient: {
          id: selectedPatientId || undefined,
          uhid: useUhidEnabled && uhid.trim() ? uhid.trim() : undefined,
          prefix,
          fullName: combinedName,
          age: effectiveAge,
          ageYears: parsedYears,
          ageMonths: parsedMonths,
          ageDays: parsedDays,
          ageUnit: effectiveUnit,
          gender,
          mobile: cleanMobile,
          email: email.trim() || undefined,
          address: address.trim() || undefined,
          aadhaar: aadhaar.trim() || undefined,
          medicalHistory: patientHistory.trim() || undefined,
          onlineReportRequested,
        },
        doctorId: doctorId || 'doc-self',
        agentId: collectionAgent || null,
        branchId,
        modality: modality || 'LAB',
        isUrgent,
        collectionTime,
        sampleCollectedAt: sampleCollectedAt.trim() || undefined,
        investigations: selectedTests.map((t) => ({
          testId: String(t.testId || t.code || t.name),
          itemType: t.itemType || 'test',
          name: t.name,
          department: t.department || 'Pathology',
          discount: Math.max(0, Number(t.discount) || 0),
        })),
        discountType: discountType === '%' ? 'percentage' : 'fixed',
        discountValue: Number(discountValue) || 0,
        discountReason: discountReason !== 'None' ? discountReason : defaultDiscountType,
        collectionCharge: Number(collectionCharge) || 0,
        paidAmount: Number(paidAmount) || 0,
        paymentMode,
        allowDue,
        sendSms,
        sendWhatsapp,
        notes: remarks.trim() || undefined,
      };

      const res = editCaseId
        ? await casesApi.updateCase(editCaseId, payload)
        : await casesApi.createCase(payload);
      if (res.success && res.data) {
        const created = res.data;
        localStorage.setItem('labsmart_active_case_id', created.id || editCaseId || '');
        localStorage.setItem('labsmart_active_bill_number', created.billNumber || editingBillNumber || '');
        setLastRegNo(created.billNumber || editingBillNumber || '');
        showToast(
          editCaseId
            ? `Bill #${created.billNumber || editingBillNumber} updated!`
            : `Bill #${created.billNumber} created! Daily Code: ${created.dailyCode}`
        );
        setTimeout(() => {
          if (nextAction === 'enter_results') onSaveAndEnterResults();
          else onSaveAndPrintBill();
        }, 500);
      } else {
        showToast(res.message || res.error?.message || 'Error generating bill', 'error');
      }
    } catch (err: any) {
      console.error('Failed to create case:', err);
      showToast(err?.message || 'Could not create the bill. Please try again.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Keyboard shortcuts: F2 = Save & Enter Results, F3 = Save & Print Bill
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (!isSaving) handleSaveCase('enter_results');
      } else if (e.key === 'F3') {
        e.preventDefault();
        if (!isSaving) handleSaveCase('printable_bill');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSaveDoctor = async (doc: DoctorData) => {
    try {
      const res = await doctorApi.createDoctor({
        name: doc.name.trim(),
        degree: doc.qualification.trim(),
        specialty: doc.speciality.trim(),
        mobile: doc.phone.trim(),
        email: '',
        address: doc.address.trim(),
        commissionPct: Number(doc.incentivePercent) || 0,
      });
      if (res.success && res.data) {
        const created = res.data;
        const details = [created.degree, created.specialty].filter(Boolean).join(', ');
        const newEntry = {
          label: `${created.name}${details ? ` (${details})` : ''}`,
          value: created.id,
        };
        setDoctorsList((prev) => [newEntry, ...prev]);
        setDoctorId(created.id);
        showToast(`Doctor ${created.name} saved & selected!`);
        return;
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to save doctor');
    }
  };

  const handleConfirmRemoveTest = () => {
    if (!testToDelete) return;
    setSelectedTests((prev) => prev.filter((t) => !(t.itemType === testToDelete.itemType && t.testId === testToDelete.testId)));
    showToast(`Removed ${testToDelete.name}`);
    setTestToDelete(null);
  };

  const handleConfirmReset = () => {
    setSelectedPatientId(undefined);
    setPrefix('Mr.' as NamePrefix);
    setFirstName('');
    setLastName('');
    setAgeYears('');
    setAgeMonths(0);
    setAgeDays(0);
    setAge(0);
    setAgeUnit('Years');
    setGender('Male');
    setMobile('');
    setUhid('');
    setAadhaar('');
    setEmail('');
    setAddress('');
    setPatientHistory('');
    setShowEmail(false);
    setShowAddress(false);
    setShowAadhaar(false);
    setShowHistory(false);
    setShowSampleCollectedAt(false);
    setOnlineReportRequested(false);
    setDoctorId('doc-self');
    setModality('LAB');
    setBranchId('main');
    setCollectionAgent('');
    setSampleCollectedAt('');
    setIsUrgent(false);
    setAllowDue(false);
    setIsPaidManuallyEdited(false);
    setSelectedTests([]);
    setDiscountValue(0);
    setDiscountReason('None');
    setCollectionCharge(0);
    setPaidAmount(0);
    setPaymentMode('Cash');
    setRemarks('');
    setIsResetConfirmOpen(false);
    showToast('New bill form cleared');
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
      {/* Top Sub-Header Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 className="h1-title">{editCaseId ? `Modify Bill${editingBillNumber ? ` (#${editingBillNumber})` : ''}` : '+ New bill'}</h2>
          <p className="text-muted" style={{ marginTop: '2px' }}>
            {editCaseId
              ? 'Update patient demographics, referring doctor, investigations, or payment details.'
              : 'Register a patient, add tests/panels/packages, and collect payment in one workflow.'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {lastRegNo && (
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#334155', backgroundColor: '#f1f5f9', padding: '6px 12px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
              Last Reg. no. <strong>{lastRegNo}</strong>
            </span>
          )}
          <span style={{ fontSize: '12px', fontWeight: 600, color: '#0369a1', backgroundColor: '#f0f9ff', padding: '6px 12px', borderRadius: '6px', border: '1px solid #bae6fd' }}>
            Courtesy limit: <strong>200 patients/day</strong>
          </span>
          <Button
            variant="secondary"
            size="sm"
            icon={<Settings size={14} />}
            onClick={() => setIsSettingsOpen(true)}
          >
            Settings
          </Button>
        </div>
      </div>

      {/* 2-Column Responsive Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 'var(--space-5)', alignItems: 'start' }}>
        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          {/* Card 1: Patient Details */}
          <Card title="1. Patient details">
            {/* Mobile Lookup Row */}
            <div style={{ marginBottom: 'var(--space-4)', position: 'relative' }}>
              <label className="form-label">Mobile number <span style={{ fontWeight: 400, color: '#64748b' }}>(Optional)</span></label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span style={{ padding: '8px 10px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', fontWeight: 600, color: '#475569' }}>
                  +91
                </span>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    className="input-control"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile (auto-fills returning patient)"
                    style={{ width: '100%', paddingRight: isSearchingPatients ? '32px' : undefined }}
                  />
                  {isSearchingPatients && (
                    <Loader2
                      size={15}
                      color="#0284c7"
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', animation: 'spin 1s linear infinite' }}
                    />
                  )}
                </div>
              </div>
              {patientMatches.length > 0 && (
                <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 40, backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', boxShadow: '0 10px 20px rgba(15,23,42,0.12)', marginTop: '4px', maxHeight: '220px', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 12px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                    <span>Select Returning Patient</span>
                    <button type="button" onClick={() => setPatientMatches([])} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                      <X size={14} />
                    </button>
                  </div>
                  {patientMatches.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applySelectedPatient(p)}
                      style={{ width: '100%', textAlign: 'left', padding: '8px 12px', border: 'none', borderBottom: '1px solid #f1f5f9', backgroundColor: '#ffffff', cursor: 'pointer', fontSize: '13px', display: 'flex', justifyContent: 'space-between' }}
                    >
                      <span><strong>{p.prefix} {p.fullName}</strong> ({p.age}{p.ageUnit?.[0] || 'Y'}/{p.gender?.[0]})</span>
                      <span style={{ color: '#64748b', fontSize: '12px' }}>{p.mobile || p.uhid}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Title*, First Name*, Last Name */}
            <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 1fr', gap: 'var(--space-3)', marginBottom: 'var(--space-4)' }}>
              <Select
                label="Title *"
                value={prefix}
                onChange={(e) => handlePrefixChange(e.target.value)}
                options={PREFIX_OPTIONS}
              />
              <Input
                label="First name"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First name"
              />
              <Input
                label="Last name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last name (optional)"
              />
            </div>

            {/* Age Triple-Field (Years, Months, Days) & Sex* */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr) 1.6fr', gap: 'var(--space-3)', marginBottom: 'var(--space-4)', alignItems: 'start' }}>
              <Input
                label="Years"
                type="number"
                placeholder="Years"
                value={ageYears}
                onChange={(e) => {
                  const val = e.target.value;
                  setAgeYears(val);
                  if (Number(val) > 0) { setAge(Number(val)); setAgeUnit('Years'); }
                }}
              />
              <Input
                label="Months"
                type="number"
                placeholder="Months"
                value={ageMonths}
                onChange={(e) => {
                  const val = e.target.value;
                  setAgeMonths(val);
                  if (Number(ageYears) === 0 && Number(val) > 0) { setAge(Number(val)); setAgeUnit('Months'); }
                }}
              />
              <Input
                label="Days"
                type="number"
                placeholder="Days"
                value={ageDays}
                onChange={(e) => {
                  const val = e.target.value;
                  setAgeDays(val);
                  if (Number(ageYears) === 0 && Number(ageMonths) === 0 && Number(val) > 0) { setAge(Number(val)); setAgeUnit('Days'); }
                }}
              />
              <div className="form-group">
                <label className="form-label">Sex <span className="required">*</span></label>
                <PillGroup
                  value={gender}
                  onChange={(val) => setGender(val)}
                  options={[
                    { label: 'Male', value: 'Male' },
                    { label: 'Female', value: 'Female' },
                    { label: 'Other', value: 'Other' },
                  ]}
                />
              </div>
            </div>

            {/* Optional Manual UHID (when Use UHID is enabled in Setup Guide) */}
            {useUhidEnabled && (
              <div ref={uhidPickerRef} style={{ marginBottom: 'var(--space-3)', maxWidth: '300px', position: 'relative' }}>
                <label className="form-label" htmlFor="bill-uhid-input">UHID</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="bill-uhid-input"
                    type="text"
                    className="input-control"
                    placeholder="Enter UHID (optional)"
                    value={uhid}
                    onFocus={() => {
                      if (uhidSuggestions.length > 0 && !selectedPatientId) setIsUhidDropdownOpen(true);
                    }}
                    onChange={(e) => {
                      setUhid(e.target.value);
                      if (selectedPatientId) setSelectedPatientId(undefined);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleUhidLookup();
                      }
                    }}
                    style={{ paddingRight: '34px' }}
                  />
                  <button
                    type="button"
                    id="uhid-lookup"
                    title="Lookup patient by UHID"
                    onClick={handleUhidLookup}
                    disabled={uhidLookupLoading}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      background: 'none',
                      border: 'none',
                      padding: '2px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#64748b',
                      cursor: uhidLookupLoading ? 'wait' : 'pointer',
                    }}
                  >
                    {uhidLookupLoading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                  </button>
                </div>
                {isUhidDropdownOpen && uhidSuggestions.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      marginTop: '4px',
                      backgroundColor: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '8px',
                      boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
                      zIndex: 40,
                      maxHeight: '220px',
                      overflowY: 'auto',
                    }}
                  >
                    {uhidSuggestions.map((p: any) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          applySelectedPatient(p);
                          setIsUhidDropdownOpen(false);
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '8px 12px',
                          border: 'none',
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '2px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                          <strong style={{ color: '#0284c7', fontFamily: 'monospace' }}>{p.uhid}</strong>
                          <span style={{ color: '#64748b', fontSize: '11px' }}>{p.mobile || 'No mobile'}</span>
                        </div>
                        <div style={{ fontSize: '12px', color: '#0f172a', fontWeight: 500 }}>
                          {p.prefix ? `${p.prefix} ` : ''}{p.fullName} ({p.ageYears ?? p.age ?? 0} {p.ageUnit || 'Y'} / {p.gender || 'M'})
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Online Report Requested */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 'var(--space-3)' }}>
              <input
                type="checkbox"
                id="onlineReport"
                checked={onlineReportRequested}
                onChange={(e) => setOnlineReportRequested(e.target.checked)}
                style={{ cursor: 'pointer', width: '16px', height: '16px' }}
              />
              <label htmlFor="onlineReport" style={{ fontSize: '13px', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                Online report requested
              </label>
            </div>

            {/* Expandable Optional Field Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: (showEmail || showAddress || showAadhaar || showHistory) ? 'var(--space-3)' : 0 }}>
              {!showEmail && (
                <button type="button" onClick={() => setShowEmail(true)} style={pillBtnStyle}>+ Email</button>
              )}
              {!showAddress && (
                <button type="button" onClick={() => setShowAddress(true)} style={pillBtnStyle}>+ Address</button>
              )}
              {!showAadhaar && (
                <button type="button" onClick={() => setShowAadhaar(true)} style={pillBtnStyle}>+ Aadhaar</button>
              )}
              {!showHistory && (
                <button type="button" onClick={() => setShowHistory(true)} style={pillBtnStyle}>+ Patient history</button>
              )}
            </div>

            {/* Expanded Optional Fields */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              {showEmail && (
                <div style={optionalFieldWrapper}>
                  <div style={optionalFieldHeader}>
                    <span className="form-label" style={{ margin: 0 }}>Email <span style={optionalBadge}>Optional</span></span>
                    <button type="button" onClick={() => { setShowEmail(false); setEmail(''); }} style={removeLinkBtn}>× Remove</button>
                  </div>
                  <input type="email" className="input-control" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="patient@example.com" />
                </div>
              )}
              {showAadhaar && (
                <div style={optionalFieldWrapper}>
                  <div style={optionalFieldHeader}>
                    <span className="form-label" style={{ margin: 0 }}>Aadhaar Number (12 Digits) <span style={optionalBadge}>Optional</span></span>
                    <button type="button" onClick={() => { setShowAadhaar(false); setAadhaar(''); }} style={removeLinkBtn}>× Remove</button>
                  </div>
                  <input type="text" maxLength={12} className="input-control" value={aadhaar} onChange={(e) => setAadhaar(e.target.value)} placeholder="12-digit Aadhaar number" />
                </div>
              )}
              {showAddress && (
                <div style={optionalFieldWrapper}>
                  <div style={optionalFieldHeader}>
                    <span className="form-label" style={{ margin: 0 }}>Address <span style={optionalBadge}>Optional</span></span>
                    <button type="button" onClick={() => { setShowAddress(false); setAddress(''); }} style={removeLinkBtn}>× Remove</button>
                  </div>
                  <textarea rows={2} className="input-control" style={{ height: 'auto', padding: '8px 10px' }} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Patient residential address" />
                </div>
              )}
              {showHistory && (
                <div style={optionalFieldWrapper}>
                  <div style={optionalFieldHeader}>
                    <span className="form-label" style={{ margin: 0 }}>Patient history <span style={optionalBadge}>Optional</span></span>
                    <button type="button" onClick={() => { setShowHistory(false); setPatientHistory(''); }} style={removeLinkBtn}>× Remove</button>
                  </div>
                  <textarea rows={2} className="input-control" style={{ height: 'auto', padding: '8px 10px' }} value={patientHistory} onChange={(e) => setPatientHistory(e.target.value)} placeholder="Relevant clinical history / notes" />
                </div>
              )}
            </div>
          </Card>

          {/* Card 2: Case Details & Investigations */}
          <Card title="2. Case details">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--space-3)', marginBottom: 'var(--space-4)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1-5)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label">Referred By *</label>
                  <button
                    type="button"
                    onClick={() => setIsDoctorModalOpen(true)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--font-size-xs)', color: 'var(--color-primary-link)', fontWeight: 600 }}
                  >
                    + Add New
                  </button>
                </div>
                <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} options={doctorsList} />
                <button
                  type="button"
                  onClick={() => { window.history.pushState({}, '', '/manage/doctors'); window.dispatchEvent(new PopStateEvent('popstate')); }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '11px', color: 'var(--color-primary-link)', padding: 0, textAlign: 'left', fontWeight: 500 }}
                >
                  Manage referrers
                </button>
              </div>

              <Select
                label="Collection centre *"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                options={[
                  { label: 'Main', value: 'main' },
                  { label: 'City Care Collection Center (AG-102)', value: 'ag102' },
                  { label: 'Sector 56 Phlebotomy Point (AG-105)', value: 'ag105' },
                ]}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1-5)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label">Sample collection agent</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {collectionAgent && (
                      <button
                        type="button"
                        onClick={() => {
                          const current = agentsList.find((a) => a.value === collectionAgent);
                          setNewAgentName(current?.label || '');
                          setNewAgentPhone('');
                          setAgentModalMode('edit');
                          setIsAgentModalOpen(true);
                        }}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--font-size-xs)', color: 'var(--color-primary-link)', fontWeight: 600 }}
                      >
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNewAgentName('');
                        setNewAgentPhone('');
                        setAgentModalMode('create');
                        setIsAgentModalOpen(true);
                      }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--font-size-xs)', color: 'var(--color-primary-link)', fontWeight: 600 }}
                    >
                      + Add new
                    </button>
                  </div>
                </div>
                <Select value={collectionAgent} onChange={(e) => setCollectionAgent(e.target.value)} options={agentsList} />
                <button
                  type="button"
                  onClick={() => { window.history.pushState({}, '', '/manage/agents'); window.dispatchEvent(new PopStateEvent('popstate')); }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '11px', color: 'var(--color-primary-link)', padding: 0, textAlign: 'left', fontWeight: 500 }}
                >
                  Manage agents
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 'var(--space-3)', marginBottom: 'var(--space-4)', alignItems: 'end' }}>
              <div className="form-group">
                <label className="form-label">Collection Date & Time</label>
                <input type="datetime-local" className="input-control" value={collectionTime} onChange={(e) => setCollectionTime(e.target.value)} />
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: isUrgent ? '#dc2626' : '#64748b', fontWeight: 600, cursor: 'pointer', paddingBottom: '8px' }}>
                <input type="checkbox" checked={isUrgent} onChange={(e) => setIsUrgent(e.target.checked)} />
                STAT / Urgent
              </label>
            </div>

            {/* Modality Selector */}
            <div style={{ marginBottom: 'var(--space-4)' }}>
              <label className="form-label" style={{ marginBottom: '6px', display: 'block' }}>Department / Case Type</label>
              <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '6px' }}>
                {MODALITIES.map((mod) => (
                  <button
                    key={mod.value}
                    type="button"
                    onClick={() => setModality(mod.value)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      border: modality === mod.value ? '1px solid #0284c7' : '1px solid #cbd5e1',
                      backgroundColor: modality === mod.value ? '#0284c7' : '#ffffff',
                      color: modality === mod.value ? '#ffffff' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {mod.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Searchable Multi-Select Combobox (Tests + Panels + Packages) */}
            <div ref={pickerRef} style={{ marginBottom: 'var(--space-4)', position: 'relative' }}>
              <label className="form-label" style={{ marginBottom: '6px', display: 'block' }}>
                Lab Investigations ({modality} — Tests, Panels & Packages)
              </label>
              <div
                onClick={() => investigationInputRef.current?.focus()}
                style={{
                  position: 'relative',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '6px',
                  minHeight: '42px',
                  padding: '6px 10px 6px 34px',
                  border: isPickerOpen ? '1px solid #2563eb' : '1px solid #cbd5e1',
                  borderRadius: '8px',
                  backgroundColor: isCatalogLoading ? '#f8fafc' : '#ffffff',
                  cursor: 'text',
                  boxShadow: isPickerOpen ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : 'none',
                }}
              >
                <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '13px', pointerEvents: 'none' }} />
                {selectedTests.map((t) => (
                  <span
                    key={`${t.itemType}:${t.testId}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '3px 9px',
                      borderRadius: '14px',
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#1e40af',
                      maxWidth: '100%',
                    }}
                  >
                    <span>{t.name} (Rs.{t.rate})</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTestToDelete(t);
                      }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1e40af', padding: 0, display: 'flex' }}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
                <input
                  ref={investigationInputRef}
                  type="text"
                  style={{
                    flex: '1 1 180px',
                    minWidth: '150px',
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    fontSize: '13px',
                    color: '#0f172a',
                    padding: '2px 0',
                  }}
                  placeholder={selectedTests.length === 0 ? 'Type to search tests, panels, or packages (e.g. CBC, Lipid, Full Body)...' : 'Add another test...'}
                  value={investigationSearch}
                  disabled={isCatalogLoading || Boolean(catalogError)}
                  onFocus={() => setIsPickerOpen(true)}
                  onChange={(e) => {
                    setInvestigationSearch(e.target.value);
                    setIsPickerOpen(true);
                  }}
                />
              </div>

              {isPickerOpen && (
                <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 50, backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)', marginTop: '4px', maxHeight: '260px', overflowY: 'auto' }}>
                  {isCatalogLoading ? (
                    <div style={{ padding: '14px', fontSize: '13px', color: '#64748b', textAlign: 'center' }}>
                      Loading the test database…
                    </div>
                  ) : catalogError ? (
                    <div style={{ padding: '14px', fontSize: '13px', color: '#b91c1c', textAlign: 'center' }}>
                      {catalogError}
                    </div>
                  ) : filteredCatalog.length === 0 ? (
                    <div style={{ padding: '14px', fontSize: '13px', color: '#64748b', textAlign: 'center' }}>
                      No matching tests, panels, or packages found for {modality}.
                    </div>
                  ) : (
                    filteredCatalog.slice(0, 350).map((entry) => {
                        const alreadyAdded = selectedTests.some((t) => t.itemType === entry.itemType && t.testId === entry.id);
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() => handleAddCatalogEntry(entry)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '9px 12px',
                            border: 'none',
                            borderBottom: '1px solid #f1f5f9',
                            backgroundColor: alreadyAdded ? '#f8fafc' : '#ffffff',
                            color: alreadyAdded ? '#94a3b8' : '#0f172a',
                            cursor: alreadyAdded ? 'default' : 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: '13px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              textTransform: 'uppercase',
                              backgroundColor: entry.itemType === 'package' ? '#fef3c7' : entry.itemType === 'panel' ? '#e0e7ff' : '#e0f2fe',
                              color: entry.itemType === 'package' ? '#b45309' : entry.itemType === 'panel' ? '#4338ca' : '#0369a1',
                            }}>
                              {entry.itemType}
                            </span>
                            <span style={{ fontWeight: 500 }}>{entry.name}</span>
                          </div>
                          <span style={{ fontWeight: 600, color: '#0284c7' }}>Rs.{entry.rate}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Selected Investigations Table */}
            <div className="table-container" style={{ marginBottom: 'var(--space-3)' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Investigation</th>
                    <th>Specimen</th>
                    <th>Delivery</th>
                    <th style={{ textAlign: 'right' }}>Rate (₹)</th>
                    <th style={{ textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTests.map((test) => (
                    <tr key={`${test.itemType}:${test.testId}`}>
                      <td>
                        <div className="table-cell-bold">{test.name}</div>
                        <span className="text-caption">{test.department}</span>
                      </td>
                      <td>{test.specimen}</td>
                      <td>{test.deliveryTime}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>₹{test.rate.toFixed(2)}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button type="button" className="btn-icon" onClick={() => setTestToDelete(test)} title="Remove">
                          <Trash2 size={16} color="var(--color-danger)" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {selectedTests.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: 'var(--space-5)', color: 'var(--text-secondary)' }}>
                        No investigations added. Search tests, panels, or packages above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Quick links below Investigations */}
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: 'var(--space-3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '12px' }}>
                <button
                  type="button"
                  onClick={() => setIsAddLabTestInfoOpen(true)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0284c7', fontWeight: 600, padding: 0 }}
                >
                  + Add New Test
                </button>
                <button
                  type="button"
                  onClick={() => window.open('/manage/ratelist', '_blank', 'noopener,noreferrer')}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0284c7', fontWeight: 600, padding: 0 }}
                >
                  Ratelist
                </button>
              </div>
            </div>

            {isOutsourceEnabled && modality === 'LAB' && (
              <div ref={outsourcePickerRef} style={{ marginBottom: 'var(--space-4)', padding: '12px', borderRadius: '8px', border: '1px solid #ddd6fe', backgroundColor: '#faf5ff', position: 'relative' }}>
                <label className="form-label" style={{ marginBottom: '6px', display: 'block', color: '#5b21b6' }}>
                  Outsource Lab Investigations
                </label>
                <div style={{ position: 'relative' }}>
                  <Search size={15} color="#7c3aed" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    className="input-control"
                    style={{ paddingLeft: '32px' }}
                    placeholder="Search outsource lab tests..."
                    value={outsourceSearch}
                    onFocus={() => setIsOutsourcePickerOpen(true)}
                    onChange={(e) => {
                      setOutsourceSearch(e.target.value);
                      setIsOutsourcePickerOpen(true);
                    }}
                  />
                </div>
                {isOutsourcePickerOpen && (
                  <div style={{ position: 'absolute', left: 12, right: 12, top: '76px', zIndex: 40, backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', boxShadow: '0 10px 25px rgba(15,23,42,0.12)', maxHeight: '220px', overflowY: 'auto' }}>
                    {catalogEntries
                      .filter((item) =>
                        !outsourceSearch.trim() ||
                        item.name.toLowerCase().includes(outsourceSearch.toLowerCase()) ||
                        item.code.toLowerCase().includes(outsourceSearch.toLowerCase())
                      )
                      .slice(0, 15)
                      .map((entry) => (
                        <button
                          key={`out-${entry.key}`}
                          type="button"
                          onClick={() => {
                            if (selectedTests.some((t) => t.itemType === entry.itemType && t.testId === entry.id)) {
                              showToast(`${entry.name} is already added.`);
                              return;
                            }
                            setSelectedTests((prev) => [
                              ...prev,
                              {
                                testId: entry.id,
                                itemType: entry.itemType,
                                code: entry.code,
                                name: `${entry.name} (Outsource)`,
                                department: 'Outsource Lab',
                                specimen: entry.specimen || 'Serum',
                                rate: entry.rate,
                                discount: 0,
                                netAmount: entry.rate,
                                deliveryTime: entry.deliveryTime || 'Within 24h',
                              },
                            ]);
                            setOutsourceSearch('');
                            setIsOutsourcePickerOpen(false);
                          }}
                          style={{ width: '100%', textAlign: 'left', padding: '8px 12px', border: 'none', borderBottom: '1px solid #f1f5f9', backgroundColor: '#ffffff', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}
                        >
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{entry.name}</span>
                          <span style={{ fontWeight: 700, color: '#6d28d9' }}>Rs.{entry.rate}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Expandable + Sample collected at */}
            {!showSampleCollectedAt ? (
              <button type="button" onClick={() => setShowSampleCollectedAt(true)} style={pillBtnStyle}>
                + Sample collected at
              </button>
            ) : (
              <div style={optionalFieldWrapper}>
                <div style={optionalFieldHeader}>
                  <span className="form-label" style={{ margin: 0 }}>Sample Collected At <span style={optionalBadge}>Optional</span></span>
                  <button type="button" onClick={() => { setShowSampleCollectedAt(false); setSampleCollectedAt(''); }} style={removeLinkBtn}>× Remove</button>
                </div>
                <input type="text" className="input-control" value={sampleCollectedAt} onChange={(e) => setSampleCollectedAt(e.target.value)} placeholder="Home / Ward / Collection Point" />
              </div>
            )}
          </Card>
        </div>

        {/* RIGHT COLUMN: Payment Details */}
        <div style={{ position: 'sticky', top: 'calc(var(--topbar-height) + var(--space-4))' }}>
          <Card title="3. Payment details">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', paddingBottom: 'var(--space-4)', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-sm)' }}>
                <span className="text-muted">Total:</span>
                <span style={{ fontWeight: 600, color: 'var(--text-headings)' }}>Rs. {grossAmount.toFixed(2)}</span>
              </div>

              {/* Discount */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="text-muted">Discount:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                    <PillGroup
                      value={discountType}
                      onChange={(t) => setDiscountType(t)}
                      options={[{ label: '₹', value: '₹' }, { label: '%', value: '%' }]}
                    />
                    <NumericInput
                      type="number"
                      min={0}
                      className="input-control"
                      style={{ width: '80px', height: '32px', textAlign: 'right', fontWeight: 700 }}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value)))}
                    />
                  </div>
                </div>
                {discountValue > 0 && (
                  <select className="select-control" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} style={{ fontSize: '12px' }}>
                    <option value="None">Default ({defaultDiscountType})</option>
                    <option value="Doctor Referral Discount">Doctor Referral Discount</option>
                    <option value="Senior Citizen Concession">Senior Citizen Concession</option>
                    <option value="Staff / Relative">Staff / Relative Concession</option>
                    <option value="Special Request">Special Management Approval</option>
                    <option value="Corporate Package">Corporate / Camp Package</option>
                  </select>
                )}
              </div>

              {/* Collection Charge */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="text-muted">Collection Charge (₹):</span>
                <NumericInput
                  type="number"
                  min={0}
                  className="input-control"
                  style={{ width: '96px', height: '32px', textAlign: 'right', fontWeight: 600 }}
                  value={collectionCharge}
                  onChange={(e) => setCollectionCharge(Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-base)', fontWeight: 700 }}>
                <span>Net Payable:</span>
                <span style={{ color: 'var(--color-primary-link)', fontSize: 'var(--font-size-lg)' }}>Rs. {netPayable.toFixed(2)}</span>
              </div>
            </div>

            {/* Amount Received & Payment Mode */}
            <div style={{ padding: 'var(--space-4) 0', borderBottom: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label className="form-label" style={{ margin: 0 }}>Amount received (₹) *</label>
                  {isPaidManuallyEdited && (
                    <button
                      type="button"
                      onClick={() => { setIsPaidManuallyEdited(false); setPaidAmount(Math.round(netPayable * 100) / 100); setAllowDue(false); }}
                      style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Pay Full
                    </button>
                  )}
                </div>
                <NumericInput
                  type="number"
                  min={0}
                  className="input-control"
                  value={paidAmount}
                  onChange={(e) => {
                    setIsPaidManuallyEdited(true);
                    setPaidAmount(Math.max(0, Number(e.target.value)));
                  }}
                  style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, color: 'var(--color-primary)' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Mode</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {(['Cash', 'UPI', 'Card', 'Insurance', 'Cheque', 'NEFT'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMode(mode)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                        border: paymentMode === mode ? '1px solid #0284c7' : '1px solid #cbd5e1',
                        backgroundColor: paymentMode === mode ? '#0284c7' : '#ffffff',
                        color: paymentMode === mode ? '#ffffff' : '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <Input
                label="Remarks"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional billing remarks"
              />

              {/* Balance Display */}
              <div
                style={{
                  padding: 'var(--space-3)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: balanceDue === 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                  border: `1px solid ${balanceDue === 0 ? 'var(--color-success-border)' : 'var(--color-danger-border)'}`,
                  color: balanceDue === 0 ? 'var(--color-success)' : 'var(--color-danger)',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: 700,
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{balanceDue === 0 ? '✓ Fully Paid' : '⚠ Balance Due:'}</span>
                <span>Rs. {balanceDue.toFixed(2)}</span>
              </div>

              {balanceDue > 0 && (
                <div style={{ padding: '10px 12px', backgroundColor: '#fffbeb', borderRadius: '6px', border: '1px solid #fde68a' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: '#92400e' }}>
                    <input type="checkbox" checked={allowDue} onChange={(e) => setAllowDue(e.target.checked)} />
                    Accept Due (₹{balanceDue.toFixed(2)} balance)
                  </label>
                </div>
              )}
            </div>

            {/* Notification Checkboxes */}
            <div style={{ padding: 'var(--space-3) 0', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer' }}>
                <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} /> Send Bill Receipt SMS to patient
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer' }}>
                <input type="checkbox" checked={sendWhatsapp} onChange={(e) => setSendWhatsapp(e.target.checked)} /> Send WhatsApp updates on report release
              </label>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2-5)', marginTop: 'var(--space-2)' }}>
              <Button
                variant="primary"
                size="lg"
                icon={isSaving ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <FileSignature size={18} />}
                onClick={() => handleSaveCase('enter_results')}
                disabled={selectedTests.length === 0 || (balanceDue > 0 && !allowDue) || isSaving}
              >
                {isSaving ? (editCaseId ? 'Updating...' : 'Registering Case...') : (editCaseId ? 'Update & Enter Results (F2)' : 'Save & Enter Results (F2)')}
              </Button>
              <Button
                variant="secondary"
                size="md"
                icon={isSaving ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Printer size={16} />}
                onClick={() => handleSaveCase('printable_bill')}
                disabled={selectedTests.length === 0 || (balanceDue > 0 && !allowDue) || isSaving}
              >
                {isSaving ? 'Processing...' : (editCaseId ? 'Update & Print Bill Receipt (F3)' : 'Save & Print Bill Receipt (F3)')}
              </Button>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '12px', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginTop: '4px' }}
                onClick={() => setIsResetConfirmOpen(true)}
              >
                <RotateCcw size={13} />
                <span>Reset / Clear Form</span>
              </button>
            </div>
          </Card>
        </div>
      </div>

      {/* Settings Modal */}
      <Modal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} title="Billing Settings" size="sm">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Select
            label="Choose default discount type"
            value={defaultDiscountType}
            onChange={(e) => setDefaultDiscountType(e.target.value)}
            options={[
              { label: 'Centre discount', value: 'Centre discount' },
              { label: 'Referrer discount', value: 'Referrer discount' },
              { label: 'Equal split discount', value: 'Equal split discount' },
            ]}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <Button variant="secondary" onClick={() => setIsSettingsOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                localStorage.setItem('labsmart_default_discount_type', defaultDiscountType);
                setIsSettingsOpen(false);
                showToast(`Default discount type saved: ${defaultDiscountType}`);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>

      {/* Toast Notification */}
      {toastMessage && (
        <div style={{ position: 'fixed', top: '80px', right: '24px', backgroundColor: toastType === 'error' ? '#7f1d1d' : '#0f172a', color: '#ffffff', padding: '12px 20px', borderRadius: '8px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.2)', zIndex: 100, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 500 }}>
          {toastType === 'error' ? <AlertCircle size={18} color="#fca5a5" /> : <CheckCircle2 size={18} color="#22c55e" />}
          <span>{toastMessage}</span>
        </div>
      )}

      <DoctorModal isOpen={isDoctorModalOpen} onClose={() => setIsDoctorModalOpen(false)} onSave={handleSaveDoctor} />

      <Modal
        isOpen={isAgentModalOpen}
        onClose={() => setIsAgentModalOpen(false)}
        title={agentModalMode === 'edit' ? 'Edit Sample Collection Agent' : 'Add Sample Collection Agent'}
        size="sm"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Input
            label="Agent Name *"
            value={newAgentName}
            onChange={(e) => setNewAgentName(e.target.value)}
            placeholder="e.g. Ramesh Kumar"
          />
          <Input
            label="Mobile Number"
            value={newAgentPhone}
            onChange={(e) => setNewAgentPhone(e.target.value)}
            placeholder="10-digit mobile"
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <Button variant="secondary" onClick={() => setIsAgentModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!newAgentName.trim()) { showToast('Agent name is required', 'error'); return; }
                try {
                  if (agentModalMode === 'edit' && collectionAgent) {
                    const res = await mastersApi.updateAgent(collectionAgent, {
                      name: newAgentName.trim(),
                      ...(newAgentPhone.trim() ? { mobile: newAgentPhone.trim() } : {}),
                    });
                    if (!res.success) throw new Error(res.message || 'Unable to update agent');
                    setAgentsList((prev) =>
                      prev.map((a) => (a.value === collectionAgent ? { ...a, label: newAgentName.trim() } : a))
                    );
                    setIsAgentModalOpen(false);
                    showToast(`Updated collection agent: ${newAgentName.trim()}`);
                  } else {
                    const res = await mastersApi.createAgent({ name: newAgentName.trim(), mobile: newAgentPhone.trim() });
                    if (!res.success || !res.data?.id) throw new Error(res.message || 'Unable to save agent');
                    const createdId = res.data.id;
                    setAgentsList((prev) => [...prev, { label: newAgentName.trim(), value: createdId }]);
                    setCollectionAgent(createdId);
                    setNewAgentName('');
                    setNewAgentPhone('');
                    setIsAgentModalOpen(false);
                    showToast(`Added collection agent: ${newAgentName.trim()}`);
                  }
                } catch (err: any) {
                  showToast(err?.message || 'Unable to save collection agent. Please try again.', 'error');
                }
              }}
            >
              {agentModalMode === 'edit' ? 'Update Agent' : 'Save Agent'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isAddLabTestInfoOpen}
        onClose={() => setIsAddLabTestInfoOpen(false)}
        title="Add new lab investigation"
        size="md"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
          <p style={{ margin: 0 }}>
            New investigations open in a separate tab so your current bill details are preserved. Choose what you want to add:
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontWeight: 700, color: '#0f172a' }}>Lab Test</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Single parameter, Multi parameter, Nested, or Document tests.</div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => window.open('/manage/tests', '_blank', 'noopener,noreferrer')}>Open Tests ↗</Button>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontWeight: 700, color: '#0f172a' }}>Test Panel</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Group multiple tests together (e.g. CBC, LFT, KFT, Lipid Profile).</div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => window.open('/manage/panels', '_blank', 'noopener,noreferrer')}>Open Panels ↗</Button>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontWeight: 700, color: '#0f172a' }}>Test Package</div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>Bundle tests and panels into a discounted health package.</div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => window.open('/manage/packages', '_blank', 'noopener,noreferrer')}>Open Packages ↗</Button>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
            <Button variant="secondary" onClick={() => setIsAddLabTestInfoOpen(false)}>Close</Button>
          </div>
        </div>
      </Modal>

      {testToDelete && (
        <ConfirmationModal
          isOpen={!!testToDelete}
          onClose={() => setTestToDelete(null)}
          onConfirm={handleConfirmRemoveTest}
          title="Remove Investigation?"
          message={`Are you sure you want to remove "${testToDelete.name}" from this bill?`}
          confirmLabel="Remove"
          cancelLabel="Keep"
          variant="danger"
        />
      )}

      {isResetConfirmOpen && (
        <ConfirmationModal
          isOpen={isResetConfirmOpen}
          onClose={() => setIsResetConfirmOpen(false)}
          onConfirm={handleConfirmReset}
          title="Clear Bill Form?"
          message="Are you sure you want to discard all entered patient details, selected investigations, and financial values?"
          confirmLabel="Clear All"
          cancelLabel="Continue Editing"
          variant="warning"
        />
      )}
    </div>
  );
};

const pillBtnStyle: React.CSSProperties = {
  padding: '5px 12px',
  borderRadius: '16px',
  border: '1px dashed #94a3b8',
  backgroundColor: '#f8fafc',
  color: '#0284c7',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
};

const optionalFieldWrapper: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: '8px',
  backgroundColor: '#f8fafc',
  border: '1px solid #e2e8f0',
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
};

const optionalFieldHeader: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const optionalBadge: React.CSSProperties = {
  fontSize: '10px',
  fontWeight: 600,
  padding: '1px 6px',
  borderRadius: '4px',
  backgroundColor: '#e2e8f0',
  color: '#475569',
  marginLeft: '6px',
};

const removeLinkBtn: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: '#dc2626',
  fontSize: '11px',
  fontWeight: 600,
  cursor: 'pointer',
};
