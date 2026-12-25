import React, { useState, useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import {
  Printer, ArrowLeft, Download, ShieldCheck,
  ChevronDown, ChevronLeft, ChevronRight, Edit2, Share2,
  Mail, MessageSquare, Sliders, Check, ExternalLink, Loader2
} from 'lucide-react';
import { casesApi, pathologyApi, settingsApi } from '../../services/api';
import { BarcodeSvg } from '../../components/atoms/BarcodeSvg';
import { Modal } from '../../components/atoms/Modal';
import { formatPatientAge } from '../../utils/formatPatientAge';

export interface ReportViewerPageProps {
  onBack: () => void;
  onNavigateEditResults?: () => void;
  onSelectCase?: (id: string) => void;
  caseId?: string;
}

interface ReportTestParam {
  name: string;
  isSubtest?: boolean;
  isHeader?: boolean;
  flag?: string; // 'L' | 'H' | ''
  observed: string;
  unit: string;
  reference: string;
  remark?: string;
  isAbnormal?: boolean;
}

interface ReportPanel {
  testId?: string;
  panelName: string;
  department: string;
  defaultInterpretation?: string;
  parameters: ReportTestParam[];
}

export const ReportViewerPage: React.FC<ReportViewerPageProps> = ({ onBack, onNavigateEditResults, onSelectCase, caseId }) => {
  const [activeCaseId, setActiveCaseId] = useState<string>(() => caseId || localStorage.getItem('labsmart_active_case_id') || '');
  const [reportLoadState, setReportLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [whatsAppLink, setWhatsAppLink] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailRecipient, setEmailRecipient] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  useEffect(() => {
    if (!whatsAppLink) return;
    const timer = window.setTimeout(() => setWhatsAppLink(''), 15 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [whatsAppLink]);
  const [reportVersion, setReportVersion] = useState<'Version 1' | 'Version 2'>('Version 2');
  const [pdfEngine, setPdfEngine] = useState<'Latest' | 'Classic'>('Latest');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const reportCanvasRef = useRef<HTMLDivElement>(null);
  const [a4PageCount, setA4PageCount] = useState(1);
  const A4_PAGE_HEIGHT_PX = 1123; // 297mm @ 96dpi

  // Keep state in sync with caseId prop
  useEffect(() => {
    const target = caseId || localStorage.getItem('labsmart_active_case_id');
    if (target && target !== activeCaseId) {
      setActiveCaseId(target);
    }
  }, [caseId]);

  // Menus & Modals
  const [isGoToOpen, setIsGoToOpen] = useState(false);
  const [goToType, setGoToType] = useState<'daily' | 'registration'>('daily');
  const [goToValue, setGoToValue] = useState('');
  const [isEditMenuOpen, setIsEditMenuOpen] = useState(false);
  const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
  const [isPrintMenuOpen, setIsPrintMenuOpen] = useState(false);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Letterhead & Print Calibration Settings
  const [withLetterhead, setWithLetterhead] = useState<boolean>(true);
  const [topMarginMm, setTopMarginMm] = useState<number>(0); // 0mm with letterhead, 55mm without
  const [bottomMarginMm, setBottomMarginMm] = useState<number>(15);
  const [showBarcode, setShowBarcode] = useState<boolean>(true);
  const [showTat, setShowTat] = useState<boolean>(true);
  const [highlightAbnormal, setHighlightAbnormal] = useState<boolean>(true);
  const [showSignatures, setShowSignatures] = useState<boolean>(true);

  // Patient & Clinical Data (loaded from backend)
  const [patientData, setPatientData] = useState({
    name: '',
    ageSex: '',
    doctor: '',
    bpc: '',
    mobile: '',
    sampleType: '',
    regDate: '',
    collectedDate: '',
    receivedDate: '',
    reportedDate: '',
  });
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [clinic, setClinic] = useState<any>(null);
  const [department, setDepartment] = useState('LABORATORY');
  const [panels, setPanels] = useState<ReportPanel[]>([]);
  const [interpretation, setInterpretation] = useState('');
  const [printLayoutSettings, setPrintLayoutSettings] = useState<{
    printCategoriesFromNewPage: boolean;
    tests: Record<string, {
      printReady: boolean;
      keepInSamePage: boolean;
      printFromNewPage: boolean;
      pageBreakAfter: boolean;
      skipInterpretation: boolean;
    }>;
    groupNotes?: Record<string, { notes?: string; remarks?: string; advice?: string }>;
    testInterpretations?: Record<string, string>;
  }>({ printCategoriesFromNewPage: true, tests: {}, groupNotes: {}, testInterpretations: {} });

  // Load dynamic data for active case
  useEffect(() => {
    if (!activeCaseId) { setReportLoadState('error'); return; }
    setReportLoadState('loading');
    setWhatsAppLink('');
    setEmailOpen(false); setEmailRecipient(''); setEmailError('');
    let cancelled = false;

    const loadData = async () => {
      try {
        const [caseRes, paramsRes, settingsRes] = await Promise.all([
          casesApi.getCaseById(activeCaseId),
          pathologyApi.getParams(activeCaseId),
          settingsApi.getSettings().catch(() => null),
        ]);
        if (cancelled) return;
        setClinic(settingsRes?.success ? settingsRes.data : null);
        if (!caseRes.success || !caseRes.data || !paramsRes.success || !paramsRes.data) throw new Error('Report data unavailable');

        if (caseRes.success && caseRes.data) {
          const c = caseRes.data;
          const regDateStr = new Date(c.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
          setPatientData({
            name: c.patient?.fullName?.toUpperCase() || '',
            ageSex: `${formatPatientAge(c.patient || {})} / ${(c.patient?.gender || '').charAt(0).toUpperCase()}`,
            doctor: typeof c.doctor === 'object' ? c.doctor?.name || '' : c.doctor || '',
            bpc: c.billNumber || c.dailyCode || '',
            mobile: c.patient?.mobile || '',
            sampleType: c.specimenType || '',
            regDate: regDateStr,
            collectedDate: c.collectedAt ? new Date(c.collectedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '',
            receivedDate: c.receivedAt ? new Date(c.receivedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '',
            reportedDate: c.reportedAt ? new Date(c.reportedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '',
          });
          setIsAuthorized(c.reportStatus === 'Signed Off' || c.status === 'Signed Off');
        }

        if (paramsRes.success && paramsRes.data) {
          const pData = paramsRes.data;
          if (pData.case?.isAuthorized && pData.patient) {
            setPatientData(prev => ({ ...prev, name: String(pData.patient.fullName || '').toUpperCase(), ageSex: `${formatPatientAge(pData.patient)} / ${String(pData.patient.gender || '').charAt(0).toUpperCase()}`, doctor: pData.doctor || '' }));
          }
          let resolvedPrintSettings = pData.printSettings || pData.case?.printSettings || null;
          if (!resolvedPrintSettings) {
            try {
              const savedTests = localStorage.getItem(`labsmart_report_layout_${activeCaseId}`);
              const savedCat = localStorage.getItem(`labsmart_report_category_layout_${activeCaseId}`);
              resolvedPrintSettings = {
                printCategoriesFromNewPage: savedCat !== null ? savedCat === 'true' : true,
                tests: savedTests ? JSON.parse(savedTests) : {},
              };
            } catch {
              resolvedPrintSettings = { printCategoriesFromNewPage: true, tests: {} };
            }
          }
          setPrintLayoutSettings({
            printCategoriesFromNewPage: resolvedPrintSettings.printCategoriesFromNewPage ?? true,
            tests: resolvedPrintSettings.tests || {},
            groupNotes: resolvedPrintSettings.groupNotes || {},
            testInterpretations: resolvedPrintSettings.testInterpretations || {},
          });

          if (pData.tests && pData.tests.length > 0) {
            setDepartment(pData.tests[0].department?.toUpperCase() || 'HAEMATOLOGY');
            const loadedPanels: ReportPanel[] = pData.tests.map((t: any) => {
              const mappedParams: ReportTestParam[] = [];
              let previousGroup = '';
              (t.parameters || []).filter((p: any) => p.isIncluded !== false).forEach((p: any) => {
                const group = String(p.groupBy || '').trim();
                if (group && group !== previousGroup) {
                  mappedParams.push({ name: group.toUpperCase(), isHeader: true, observed: '', unit: '', reference: '' });
                }
                previousGroup = group;

                const flagStr = p.flag === 'FLAG_HIGH' || p.flag === 'HIGH' || p.flag === 'CRITICAL_HIGH' || p.flag === 'H' ? 'H' : p.flag === 'FLAG_LOW' || p.flag === 'LOW' || p.flag === 'CRITICAL_LOW' || p.flag === 'L' ? 'L' : '';
                const valStr = p.value !== undefined && p.value !== null && p.value !== '' ? String(p.value) : p.currentValue || '—';
                const isAbnormalVal = Boolean(flagStr);

                mappedParams.push({
                  name: p.name.toUpperCase(),
                  isSubtest: Boolean(group || p.isSubtest),
                  flag: flagStr || (isAbnormalVal ? 'H' : ''),
                  observed: valStr,
                  unit: p.unit || '',
                  reference: p.displayRange || p.referenceInterval || 'Not specified',
                  remark: p.remark || '',
                  isAbnormal: isAbnormalVal,
                });
              });

              return {
                testId: t.testId || t.id || t.testCode,
                panelName: t.testName?.toUpperCase() || t.name?.toUpperCase() || 'INVESTIGATION REPORT',
                department: t.department?.toUpperCase() || 'HAEMATOLOGY',
                defaultInterpretation: t.defaultInterpretation || '',
                parameters: mappedParams,
              };
            });
            setPanels(loadedPanels);
          }

          if (pData.case?.interpretation || pData.interpretation?.text) {
            setInterpretation(pData.case?.interpretation || pData.interpretation?.text);
          } else {
            setInterpretation('');
          }
        }
        setReportLoadState('ready');
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load report data from backend:', err);
        setReportLoadState('error');
      }
    };

    loadData();
    return () => { cancelled = true; };
  }, [activeCaseId]);

  // Measure rendered report height to divide preview into A4 pages (210mm x 297mm)
  useEffect(() => {
    const el = reportCanvasRef.current;
    if (!el || reportLoadState !== 'ready') return;
    const updatePages = () => {
      const h = el.scrollHeight || A4_PAGE_HEIGHT_PX;
      setA4PageCount(Math.max(1, Math.ceil(h / A4_PAGE_HEIGHT_PX)));
    };
    updatePages();
    const ro = new ResizeObserver(updatePages);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reportLoadState, panels, reportVersion, withLetterhead, topMarginMm, interpretation]);

  const getLetterheadMarginsMm = () => {
    let lhCfg: Record<string, unknown> = {};
    try {
      lhCfg = clinic?.letterheadConfig ? JSON.parse(clinic.letterheadConfig) : {};
    } catch {
      lhCfg = {};
    }
    const toMm = (cfgCmVal: unknown, mmVal: unknown, fallbackMm: number) => {
      const parsedCm = Number(cfgCmVal);
      if (Number.isFinite(parsedCm) && parsedCm >= 0) return Math.round(parsedCm * 10);
      const parsedMm = Number(mmVal);
      if (Number.isFinite(parsedMm) && parsedMm >= 0) return Math.round(parsedMm);
      return fallbackMm;
    };
    return {
      headerMm: toMm(lhCfg.headerHeightCm, clinic?.headerMarginMm, 36),
      footerMm: toMm(lhCfg.footerHeightCm, clinic?.footerMarginMm, 27),
      leftMm: toMm(lhCfg.marginLeftCm, clinic?.leftMarginMm, 8),
      rightMm: toMm(lhCfg.marginRightCm, clinic?.rightMarginMm, 8),
    };
  };

  // Adjust top margin when toggling letterhead
  const handleToggleLetterhead = (withLH: boolean) => {
    setWithLetterhead(withLH);
    if (!withLH) {
      setTopMarginMm(getLetterheadMarginsMm().headerMm);
    } else {
      setTopMarginMm(0);
    }
  };

  const handlePrint = (mode: 'with' | 'without' | 'a5') => {
    setIsPrintMenuOpen(false);
    if (mode === 'without') {
      setWithLetterhead(false);
      setTopMarginMm(getLetterheadMarginsMm().headerMm);
    } else {
      setWithLetterhead(true);
      setTopMarginMm(0);
    }
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleDownloadPdf = async () => {
    if (!activeCaseId) { setFeedback('Open a saved report first.'); return; }
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setFeedback('');
    try {
      const pdf = await pathologyApi.downloadReportPdf(activeCaseId);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(patientData.bpc || 'lab-report').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err: any) {
      setFeedback(err?.message || 'Could not download the report PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleWhatsAppShare = async () => {
    const digits = patientData.mobile.replace(/\D/g, '');
    const recipient = /^\d{10}$/.test(digits) ? `91${digits}` : /^91\d{10}$/.test(digits) ? digits : '';
    if (!isAuthorized || !activeCaseId) { setFeedback('Only signed reports can be shared.'); return; }
    if (!recipient) { setFeedback('A valid patient mobile number is required.'); return; }
    const result = await pathologyApi.createReportShare(activeCaseId);
    if (!result.success || !result.data?.url) { setFeedback(result.message || 'Secure report sharing is not configured.'); return; }
    const message = encodeURIComponent(`Your laboratory report is ready. This link expires in 15 minutes: ${result.data.url}`);
    setWhatsAppLink(`https://wa.me/${recipient}?text=${message}`);
    setFeedback('A 15-minute report link is ready. Open WhatsApp to review and send it.');
  };

  const handleEmailReport = async () => {
    if (activeCaseId && isAuthorized && !emailSending) {
      setEmailSending(true); setEmailError('');
      try {
        const result = await pathologyApi.emailReport(activeCaseId, emailRecipient.trim() || undefined);
        if (!result.success) throw new Error(result.message || 'Email failed');
        setEmailOpen(false);
        setFeedback('The mail server accepted the report email.');
        setTimeout(() => setFeedback(null), 3500);
      } catch (err) {
        setEmailError(err instanceof Error ? err.message : 'Could not send the report email.');
      } finally { setEmailSending(false); }
    } else {
      setFeedback('Open a saved report before emailing.');
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  const openCaseReport = (nextCase: any) => {
    if (!nextCase?.id) return;
    localStorage.setItem('labsmart_active_case_id', nextCase.id);
    localStorage.setItem('labsmart_active_bill_number', nextCase.billNumber || nextCase.dailyCode || '');
    setActiveCaseId(nextCase.id);
    onSelectCase?.(nextCase.id);
    setIsGoToOpen(false);
    setGoToValue('');
    setFeedback(`Opened report ${nextCase.billNumber || nextCase.dailyCode}.`);
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleGoToCase = async () => {
    const reference = goToValue.trim();
    if (!reference) {
      setFeedback(`Enter a ${goToType === 'daily' ? 'daily case' : 'registration'} number first.`);
      return;
    }
    try {
      const res = await casesApi.listCases({ search: reference, modality: 'LAB', limit: 100 });
      const caseList = res?.data?.cases || res?.data || [];
      const normalized = reference.toLowerCase();
      const matched = caseList.find((item: any) => {
        const candidate = goToType === 'daily' ? item.dailyCode : item.billNumber;
        return String(candidate || '').toLowerCase() === normalized;
      });
      if (matched) openCaseReport(matched);
      else setFeedback(`No LAB report found for ${reference}.`);
    } catch (err) {
      console.error('Failed to find report:', err);
      setFeedback('Could not load that report. Please try again.');
    }
  };

  const handleAdjacentReport = async (direction: -1 | 1) => {
    try {
      const res = await pathologyApi.getAdjacentCases(activeCaseId);
      if (!res.success) throw new Error(res.message || 'Could not load adjacent report');
      const nextCase = direction < 0 ? res.data?.newer : res.data?.older;
      if (nextCase) openCaseReport(nextCase);
      else setFeedback(direction < 0 ? 'No newer LAB report is available.' : 'No older LAB report is available.');
    } catch (err) {
      console.error('Failed to load adjacent report:', err);
      setFeedback('Could not change report. Please try again.');
    }
  };

  if (reportLoadState !== 'ready') {
    return <div role="status" style={{ padding: 24 }}>{reportLoadState === 'loading' ? 'Loading report…' : 'Unable to load the report. Return to results and try again.'} <button type="button" onClick={onBack}>Back</button></div>;
  }

  const lhMarginsMm = getLetterheadMarginsMm();

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', paddingBottom: '60px' }}>
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: ${!withLetterhead ? `${topMarginMm}mm` : '8mm'} ${lhMarginsMm.rightMm}mm ${!withLetterhead ? `${lhMarginsMm.footerMm}mm` : '8mm'} ${lhMarginsMm.leftMm}mm !important;
          }
          #official-lab-report {
            padding: 0 !important;
            min-height: auto !important;
          }
        }
      `}</style>
      {/* =========================================================================
          1. TOP LABSMART LIS v2 CONTROL & NAVIGATION BAR (no-print)
          ========================================================================= */}
      <div className="no-print" style={{ marginBottom: '14px' }}>
        {/* Top Row: Back button, Title, Version, Badges & Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
          {/* Left: Back & Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 12px',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '5px',
                color: '#334155',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={15} />
              <span>Back</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ margin: 0, fontSize: '24px', lineHeight: 1.2, color: '#1e293b', fontWeight: 700 }}>
                Lab report
              </h1>

              {/* Version dropdown */}
              <select
                value={reportVersion}
                onChange={(e) => setReportVersion(e.target.value as 'Version 1' | 'Version 2')}
                aria-label="Report version"
                style={{
                  padding: '4px 8px',
                  color: '#2563eb',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #93c5fd',
                  borderRadius: '5px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <option value="Version 1">Version 1</option>
                <option value="Version 2">Version 2</option>
              </select>
            </div>

            {/* Badges: Reg No, Gender, Status, Printed */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ padding: '3px 8px', borderRadius: '4px', background: '#fef3c7', color: '#b45309', fontSize: '12px', fontWeight: 700 }}>
                Reg no. {patientData.bpc}
              </span>
              <span style={{ padding: '3px 8px', borderRadius: '4px', background: '#fce7f3', color: '#db2777', fontSize: '12px', fontWeight: 700 }}>
                {patientData.ageSex.includes('/ F') ? 'FEMALE' : patientData.ageSex.includes('/ M') ? 'MALE' : 'OTHER'}
              </span>
              <span style={{ padding: '3px 8px', borderRadius: '4px', background: isAuthorized ? '#16a34a' : '#d97706', color: '#ffffff', fontSize: '12px', fontWeight: 700 }}>
                {isAuthorized ? 'Signed off' : 'In progress'}
              </span>
              <span style={{ padding: '3px 8px', borderRadius: '4px', background: '#e0f2fe', color: '#0369a1', fontSize: '12px', fontWeight: 700 }}>
                A4 • {a4PageCount} {a4PageCount === 1 ? 'Page' : 'Pages'}
              </span>
            </div>
          </div>

          {/* Right: Sequential Navigation, Engine & Print/Share Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Go to Popover */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setIsGoToOpen((o) => !o)}
                style={{
                  padding: '6px 12px',
                  border: '1px solid #93c5fd',
                  borderRadius: '5px',
                  backgroundColor: '#eff6ff',
                  color: '#2563eb',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                Go to <ChevronDown size={13} />
              </button>
              {isGoToOpen && (
                <div style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, width: '340px', padding: '16px', border: '1px solid #cbd5e1', borderRadius: '8px', backgroundColor: '#ffffff', boxShadow: '0 10px 25px rgba(0,0,0,0.15)', zIndex: 40 }}>
                  <h3 style={{ margin: '0 0 12px', color: '#1e293b', fontSize: '15px', fontWeight: 700 }}>Jump to Report</h3>
                  <div style={{ display: 'flex', gap: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px', marginBottom: '12px' }}>
                    <button
                      type="button"
                      onClick={() => setGoToType('daily')}
                      style={{ background: 'none', border: 'none', color: goToType === 'daily' ? '#2563eb' : '#64748b', fontSize: '13px', fontWeight: goToType === 'daily' ? 700 : 500, cursor: 'pointer', borderBottom: goToType === 'daily' ? '2px solid #2563eb' : 'none', paddingBottom: '4px' }}
                    >
                      Daily case no.
                    </button>
                    <button
                      type="button"
                      onClick={() => setGoToType('registration')}
                      style={{ background: 'none', border: 'none', color: goToType === 'registration' ? '#2563eb' : '#64748b', fontSize: '13px', fontWeight: goToType === 'registration' ? 700 : 500, cursor: 'pointer', borderBottom: goToType === 'registration' ? '2px solid #2563eb' : 'none', paddingBottom: '4px' }}
                    >
                      Registration no.
                    </button>
                  </div>
                  <input
                    value={goToValue}
                    onChange={(e) => setGoToValue(e.target.value)}
                    placeholder={goToType === 'daily' ? 'e.g. L1' : 'e.g. 3559'}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleGoToCase(); }}
                    style={{ width: '100%', height: '34px', padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: '5px', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                    <button type="button" onClick={handleGoToCase} style={{ flex: 1, padding: '7px 14px', border: 'none', borderRadius: '5px', backgroundColor: '#2563eb', color: '#ffffff', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                      View
                    </button>
                    <button type="button" onClick={() => { setIsGoToOpen(false); onNavigateEditResults?.(); }} style={{ flex: 1, padding: '7px 14px', border: '1px solid #cbd5e1', borderRadius: '5px', backgroundColor: '#ffffff', color: '#475569', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}>
                      Enter results
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Edit < > Split Buttons */}
            <div style={{ display: 'inline-flex', borderRadius: '5px', overflow: 'hidden', border: '1px solid #93c5fd' }}>
              <button type="button" title="Previous case (Edit)" onClick={() => handleAdjacentReport(-1)} style={{ padding: '6px 7px', border: 'none', backgroundColor: '#eff6ff', color: '#2563eb', cursor: 'pointer' }}>
                <ChevronLeft size={14} />
              </button>
              <button type="button" onClick={() => onNavigateEditResults?.()} style={{ padding: '6px 9px', border: 'none', borderLeft: '1px solid #bfdbfe', borderRight: '1px solid #bfdbfe', backgroundColor: '#eff6ff', color: '#2563eb', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                Edit
              </button>
              <button type="button" title="Next case (Edit)" onClick={() => handleAdjacentReport(1)} style={{ padding: '6px 7px', border: 'none', backgroundColor: '#eff6ff', color: '#2563eb', cursor: 'pointer' }}>
                <ChevronRight size={14} />
              </button>
            </div>

            {/* View < > Split Buttons */}
            <div style={{ display: 'inline-flex', borderRadius: '5px', overflow: 'hidden', border: '1px solid #93c5fd' }}>
              <button type="button" title="Previous case (View)" onClick={() => handleAdjacentReport(-1)} style={{ padding: '6px 7px', border: 'none', backgroundColor: '#eff6ff', color: '#2563eb', cursor: 'pointer' }}>
                <ChevronLeft size={14} />
              </button>
              <button type="button" onClick={() => setIsViewMenuOpen((o) => !o)} style={{ padding: '6px 9px', border: 'none', borderLeft: '1px solid #bfdbfe', borderRight: '1px solid #bfdbfe', backgroundColor: '#eff6ff', color: '#2563eb', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                View <ChevronDown size={11} />
              </button>
              <button type="button" title="Next case (View)" onClick={() => handleAdjacentReport(1)} style={{ padding: '6px 7px', border: 'none', backgroundColor: '#eff6ff', color: '#2563eb', cursor: 'pointer' }}>
                <ChevronRight size={14} />
              </button>
              {isViewMenuOpen && (
                <div style={{ position: 'absolute', top: 'calc(100% + 5px)', zIndex: 30, backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: '5px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', padding: '4px' }}>
                  <button type="button" onClick={() => { setReportVersion('Version 1'); setIsViewMenuOpen(false); }} style={{ width: '100%', padding: '6px 10px', textAlign: 'left', border: 'none', background: 'none', fontSize: '12px', cursor: 'pointer' }}>Version 1</button>
                  <button type="button" onClick={() => { setReportVersion('Version 2'); setIsViewMenuOpen(false); }} style={{ width: '100%', padding: '6px 10px', textAlign: 'left', border: 'none', background: 'none', fontSize: '12px', cursor: 'pointer' }}>Version 2</button>
                </div>
              )}
            </div>

            {/* PDF Engine */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: '#64748b' }}>
              <span>Engine:</span>
              <select
                value={pdfEngine}
                onChange={(e) => setPdfEngine(e.target.value as 'Latest' | 'Classic')}
                style={{ padding: '4px 6px', border: '1px solid #fed7aa', borderRadius: '4px', backgroundColor: '#fff7ed', color: '#ea580c', fontWeight: 700, fontSize: '12px' }}
              >
                <option value="Latest">Latest</option>
                <option value="Classic">Classic</option>
              </select>
            </div>

            {/* Split Print Button */}
            <div style={{ position: 'relative', display: 'inline-flex' }}>
              <button
                type="button"
                onClick={() => handlePrint('with')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '5px 0 0 5px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPrintMenuOpen((o) => !o)}
                style={{
                  padding: '7px 7px',
                  backgroundColor: '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  borderLeft: '1px solid #3b82f6',
                  borderRadius: '0 5px 5px 0',
                  cursor: 'pointer',
                }}
              >
                <ChevronDown size={14} />
              </button>
              {isPrintMenuOpen && (
                <div style={{ position: 'absolute', top: 'calc(100% + 5px)', right: 0, width: '220px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', boxShadow: '0 8px 20px rgba(0,0,0,0.12)', zIndex: 40, padding: '4px 0' }}>
                  <button type="button" onClick={() => handlePrint('with')} style={{ width: '100%', padding: '8px 12px', textAlign: 'left', border: 'none', background: 'none', fontSize: '12px', cursor: 'pointer', color: '#1e293b' }}>
                    Print with letterhead
                  </button>
                  <button type="button" onClick={() => handlePrint('without')} style={{ width: '100%', padding: '8px 12px', textAlign: 'left', border: 'none', background: 'none', fontSize: '12px', cursor: 'pointer', color: '#1e293b' }}>
                    Print without letterhead (Pre-printed)
                  </button>
                  <button type="button" onClick={() => handlePrint('a5')} style={{ width: '100%', padding: '8px 12px', textAlign: 'left', border: 'none', background: 'none', fontSize: '12px', cursor: 'pointer', color: '#1e293b' }}>
                    Print in A5 format
                  </button>
                </div>
              )}
            </div>

            {/* Download PDF Button */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf || reportLoadState !== 'ready'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '7px 12px',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '5px',
                color: '#334155',
                fontSize: '12px',
                fontWeight: 600,
                cursor: isDownloadingPdf ? 'wait' : 'pointer',
                opacity: isDownloadingPdf ? 0.7 : 1,
              }}
            >
              {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              <span>{isDownloadingPdf ? 'Downloading...' : 'PDF'}</span>
            </button>

            {/* WhatsApp Share Button */}
            <button type="button" disabled={!isAuthorized || reportLoadState !== 'ready'} onClick={() => { setEmailError(''); setEmailOpen(true); }} className="btn btn-secondary" title={isAuthorized ? 'Email signed report' : 'Sign the report before emailing'}>
              <Mail size={14} /> <span>Email</span>
            </button>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '7px 12px',
                backgroundColor: '#16a34a',
                border: 'none',
                borderRadius: '5px',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Share2 size={14} />
              <span>WhatsApp</span>
            </button>

            {/* Calibration Settings Toggle */}
            <button
              type="button"
              onClick={() => setIsCalibrationOpen((o) => !o)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '7px 10px',
                backgroundColor: isCalibrationOpen ? '#e2e8f0' : '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '5px',
                color: '#475569',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              title="Calibration & Letterhead Options"
            >
              <Sliders size={14} />
              <span>Settings</span>
            </button>
          </div>
        </div>

        <Modal isOpen={emailOpen} onClose={() => { if (!emailSending) setEmailOpen(false); }} title="Email report">
          <form onSubmit={event => { event.preventDefault(); void handleEmailReport(); }}>
            <label>Recipient email <input type="email" className="input-control" value={emailRecipient} onChange={event => setEmailRecipient(event.target.value)} placeholder="Use patient's email if left blank" disabled={emailSending} /></label>
            {emailError && <p role="alert">{emailError}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}><button type="submit" className="btn btn-primary" disabled={emailSending}>{emailSending ? 'Sending…' : 'Send report'}</button><button type="button" className="btn btn-secondary" disabled={emailSending} onClick={() => setEmailOpen(false)}>Cancel</button></div>
          </form>
        </Modal>

        {/* Feedback Alert */}
        {feedback && (
          <div style={{ marginTop: '8px', padding: '6px 12px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '5px', color: '#166534', fontSize: '12px', fontWeight: 600 }}>
            {feedback}
          </div>
        )}
        {whatsAppLink && <p><a href={whatsAppLink} target="_blank" rel="noopener noreferrer">Open WhatsApp to review report link</a></p>}

        {/* Calibration & Letterhead Drawer */}
        {isCalibrationOpen && (
          <div style={{ marginTop: '10px', padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', fontSize: '12px' }}>
            {/* Letterhead Switch */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 700, color: '#334155' }}>Letterhead Mode:</span>
              <button
                type="button"
                onClick={() => handleToggleLetterhead(true)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: withLetterhead ? '#2563eb' : '#ffffff',
                  color: withLetterhead ? '#ffffff' : '#334155',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                With Letterhead
              </button>
              <button
                type="button"
                onClick={() => handleToggleLetterhead(false)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: !withLetterhead ? '#2563eb' : '#ffffff',
                  color: !withLetterhead ? '#ffffff' : '#334155',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Without Letterhead (Pre-printed Paper)
              </button>
            </div>

            {/* Top Margin Slider */}
            {!withLetterhead && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontWeight: 600, color: '#475569' }}>Top Clearance:</span>
                <input
                  type="range"
                  min="0"
                  max="120"
                  value={topMarginMm}
                  onChange={(e) => setTopMarginMm(Number(e.target.value))}
                  style={{ width: '100px' }}
                />
                <span style={{ fontWeight: 700, color: '#1e293b', minWidth: '45px' }}>{topMarginMm} mm</span>
              </div>
            )}

            {/* Checkbox Options */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', color: '#475569' }}>
                <input type="checkbox" checked={showBarcode} onChange={(e) => setShowBarcode(e.target.checked)} />
                <span>Barcode</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', color: '#475569' }}>
                <input type="checkbox" checked={false} disabled />
                <span>QR verification unavailable</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', color: '#475569' }}>
                <input type="checkbox" checked={showTat} onChange={(e) => setShowTat(e.target.checked)} />
                <span>Timestamps</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', color: '#475569' }}>
                <input type="checkbox" checked={showSignatures} onChange={(e) => setShowSignatures(e.target.checked)} />
                <span>Signatures</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          2. OFFICIAL A4 LABORATORY REPORT CANVAS (Pixel-Perfect Mirror)
          ========================================================================= */}
      <div
        id="official-lab-report"
        ref={reportCanvasRef}
        style={{
          backgroundColor: '#ffffff',
          width: '100%',
          maxWidth: '794px',
          margin: '0 auto',
          padding: '24px 32px',
          boxSizing: 'border-box',
          borderRadius: '4px',
          border: '1px solid #cbd5e1',
          boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
          color: '#0f172a',
          fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif",
          minHeight: '1123px',
          position: 'relative',
        }}
      >
        {/* Visual A4 Page Break Dividers on Screen (no-print) */}
        {a4PageCount > 1 && Array.from({ length: a4PageCount - 1 }, (_, i) => (
          <div
            key={`a4-break-${i}`}
            className="no-print"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: `${(i + 1) * A4_PAGE_HEIGHT_PX}px`,
              zIndex: 20,
              pointerEvents: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: '22px',
              backgroundColor: '#f1f5f9',
              borderTop: '1px dashed #94a3b8',
              borderBottom: '1px dashed #94a3b8',
              transform: 'translateY(-50%)',
            }}
          >
            <span
              style={{
                backgroundColor: '#e2e8f0',
                color: '#334155',
                fontSize: '10px',
                fontWeight: 700,
                padding: '1px 10px',
                borderRadius: '999px',
                letterSpacing: '0.04em',
              }}
            >
              A4 Page {i + 1} End • Page {i + 2} Starts
            </span>
          </div>
        ))}
        {/* Dynamic Pre-printed Letterhead Clearance Spacing */}
        {!withLetterhead && topMarginMm > 0 && (
          <div className="no-print" style={{ height: `${topMarginMm * 3.78}px`, width: '100%' }} />
        )}

        {/* CLINIC OFFICIAL LETTERHEAD HEADER (Rendered when withLetterhead = true) */}
        {withLetterhead && (() => {
          let lhCfg: any = {};
          try {
            lhCfg = clinic?.letterheadConfig ? JSON.parse(clinic.letterheadConfig) : {};
          } catch {}
          const lhImage = lhCfg.imageUrl || clinic?.logoUrl || '';
          const lhHeaderCm = Number(lhCfg.headerHeightCm || (clinic?.headerMarginMm ? clinic.headerMarginMm / 10 : 3.6));
          if (lhImage) {
            return (
              <div style={{ marginBottom: '12px', width: '100%', overflow: 'hidden' }}>
                <img
                  src={lhImage}
                  alt={clinic?.clinicName || 'Laboratory Letterhead'}
                  style={{
                    width: '100%',
                    maxHeight: `${Math.max(90, Math.round(lhHeaderCm * 37.8))}px`,
                    objectFit: 'cover',
                    objectPosition: 'top center',
                    display: 'block',
                  }}
                />
              </div>
            );
          }
          return (
            <div style={{ borderBottom: '2px solid #0f172a', paddingBottom: '14px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.01em', textTransform: 'uppercase' }}>
                    {clinic?.clinicName || 'Laboratory report'}
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '11px', fontWeight: 600, color: '#0284c7' }}>
                    {clinic?.tagline || ''}
                  </p>
                  <p style={{ margin: '3px 0 0', fontSize: '10px', color: '#475569' }}>
                    {[clinic?.address, clinic?.addressLine2, clinic?.city, clinic?.stateName, clinic?.postalCode, clinic?.phone, clinic?.email].filter(Boolean).join(' • ')}
                  </p>
                </div>
              </div>
            </div>
          );
        })()}

        {/* PATIENT DEMOGRAPHICS HEADER: Version 1 (Boxed 3-col with Barcode on Right) vs Version 2 (Horizontal borders + vertical dividers + Bold Name + Barcode in Middle) */}
        {reportVersion === 'Version 1' ? (
          <div style={{ border: '1px solid #0f172a', padding: '10px 14px', marginBottom: '14px', backgroundColor: '#ffffff', fontSize: '11.5px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1.05fr 0.9fr', gap: '12px', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '3px' }}>
                  <span style={{ color: '#334155', minWidth: '88px' }}>Patient Name:</span>
                  <span style={{ color: '#0f172a' }}>{patientData.name}</span>
                </div>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '3px' }}>
                  <span style={{ color: '#334155', minWidth: '88px' }}>Age / Sex:</span>
                  <span>{patientData.ageSex}</span>
                </div>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '3px' }}>
                  <span style={{ color: '#334155', minWidth: '88px' }}>Referred By:</span>
                  <span>{patientData.doctor}</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <span style={{ color: '#334155', minWidth: '88px' }}>{clinic?.regNoAlias || 'BPC'}</span>
                  <span>{patientData.bpc}</span>
                </div>
              </div>
              <div>
                {showTat && (
                  <>
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '3px' }}>
                      <span style={{ color: '#334155', minWidth: '82px' }}>Registered On:</span>
                      <span>{patientData.regDate}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '3px' }}>
                      <span style={{ color: '#334155', minWidth: '82px' }}>Collected On:</span>
                      <span>{patientData.collectedDate}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '3px' }}>
                      <span style={{ color: '#334155', minWidth: '82px' }}>Received On:</span>
                      <span>{patientData.receivedDate}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <span style={{ color: '#334155', minWidth: '82px' }}>Reported On:</span>
                      <span>{patientData.reportedDate}</span>
                    </div>
                  </>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                {showBarcode && (
                  <>
                    <BarcodeSvg value={patientData.bpc || '0000'} width={125} height={32} />
                    <div style={{ fontSize: '10px', fontWeight: 700, color: '#0f172a', marginTop: '2px', letterSpacing: '0.06em' }}>
                      {patientData.bpc}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
        <div style={{ borderBottom: '2px solid #0f172a', borderTop: withLetterhead ? 'none' : '2px solid #0f172a', paddingBottom: '12px', paddingTop: withLetterhead ? '0' : '8px', marginBottom: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.9fr 1.1fr 0.6fr', gap: '10px', alignItems: 'start', fontSize: '12px' }}>
            {/* Col 1: Patient Details */}
            <div style={{ borderRight: '1px solid #e2e8f0', paddingRight: '10px' }}>
              <div style={{ fontSize: '16px', fontWeight: 900, color: '#0f172a', marginBottom: '5px' }}>
                {patientData.name}
              </div>
              <div style={{ display: 'flex', gap: '4px', marginBottom: '2px' }}>
                <span style={{ color: '#475569', minWidth: '80px', fontWeight: 600 }}>Age / Sex</span>
                <span style={{ fontWeight: 600 }}>: {patientData.ageSex}</span>
              </div>
              <div style={{ display: 'flex', gap: '4px', marginBottom: '2px' }}>
                <span style={{ color: '#475569', minWidth: '80px', fontWeight: 600 }}>Referred by</span>
                <span style={{ fontWeight: 600 }}>: {patientData.doctor}</span>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <span style={{ color: '#475569', minWidth: '80px', fontWeight: 600 }}>BPC / Reg</span>
                <span style={{ fontWeight: 700 }}>: #{patientData.bpc}</span>
              </div>
            </div>

            {/* Col 2: Sample Barcode */}
            {showBarcode ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <BarcodeSvg value={patientData.bpc || activeCaseId || '0000'} width={150} height={34} />
                <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '2px', marginTop: '2px' }}>
                  {patientData.bpc}
                </span>
                <span style={{ fontSize: '9px', color: '#64748b' }}>
                  {patientData.sampleType}
                </span>
              </div>
            ) : <div />}

            {/* Col 3: Specimen & Turnaround Timestamps */}
            {showTat ? (
              <div style={{ fontSize: '11px' }}>
                <div style={{ display: 'flex', gap: '4px', marginBottom: '2px' }}>
                  <span style={{ color: '#475569', minWidth: '90px' }}>Registered on</span>
                  <span>: {patientData.regDate}</span>
                </div>
                <div style={{ display: 'flex', gap: '4px', marginBottom: '2px' }}>
                  <span style={{ color: '#475569', minWidth: '90px' }}>Collected on</span>
                  <span>: {patientData.collectedDate}</span>
                </div>
                <div style={{ display: 'flex', gap: '4px', marginBottom: '2px' }}>
                  <span style={{ color: '#475569', minWidth: '90px' }}>Received on</span>
                  <span>: {patientData.receivedDate}</span>
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <span style={{ color: '#475569', minWidth: '90px' }}>Reported on</span>
                  <span>: {patientData.reportedDate}</span>
                </div>
              </div>
            ) : <div />}

            <div />
          </div>
        </div>
        )}

        {/* INVESTIGATION TEST PANELS */}
        {(() => {
          const visiblePanels = panels.filter((panel) => {
            const ts = panel.testId ? printLayoutSettings.tests[panel.testId] : undefined;
            return ts ? ts.printReady !== false : true;
          });
          const shouldSkipInterpretation =
            visiblePanels.length > 0 &&
            visiblePanels.every((panel) => {
              const ts = panel.testId ? printLayoutSettings.tests[panel.testId] : undefined;
              return Boolean(ts?.skipInterpretation);
            });

          return (
            <>
              {visiblePanels.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', border: '1px dashed #cbd5e1', borderRadius: '6px', marginBottom: '16px', fontSize: '12px' }}>
                  No tests marked as &quot;Print ready&quot; for this report. Enable &quot;Print ready&quot; in Enter Results to include tests in the PDF/printout.
                </div>
              ) : (
                visiblePanels.map((panel, pIdx) => {
                  const ts = panel.testId ? printLayoutSettings.tests[panel.testId] : undefined;
                  const categoryChanged = pIdx > 0 && visiblePanels[pIdx - 1].department !== panel.department;
                  const breakBefore =
                    (ts?.printFromNewPage && pIdx > 0) ||
                    (printLayoutSettings.printCategoriesFromNewPage && categoryChanged);

                  const keepPanelTogether = ts?.keepInSamePage !== false && panel.parameters.length <= 10;

                  return (
                    <div
                      key={pIdx}
                      style={{
                        marginBottom: '16px',
                        pageBreakBefore: breakBefore ? 'always' : undefined,
                        breakBefore: breakBefore ? 'page' : undefined,
                        pageBreakInside: keepPanelTogether ? 'avoid' : undefined,
                        breakInside: keepPanelTogether ? 'avoid' : undefined,
                        pageBreakAfter: ts?.pageBreakAfter ? 'always' : undefined,
                        breakAfter: ts?.pageBreakAfter ? 'page' : undefined,
                      }}
                    >
                      {/* Visual Page Break marker when test/category starts on a new A4 page */}
                      {breakBefore && (
                        <div
                          className="no-print"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            margin: '10px 0 12px',
                            color: '#64748b',
                            fontSize: '10px',
                            fontWeight: 700,
                          }}
                        >
                          <div style={{ flex: 1, borderTop: '1px dashed #94a3b8' }} />
                          <span>New A4 Page Break</span>
                          <div style={{ flex: 1, borderTop: '1px dashed #94a3b8' }} />
                        </div>
                      )}

                      {/* Department & Test Heading */}
                      <div style={{ fontSize: '12px', fontWeight: 900, color: '#334155', letterSpacing: '0.06em', marginBottom: '2px' }}>
                        {panel.department}
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a', letterSpacing: '0.02em', marginBottom: '6px' }}>
                        {panel.panelName}
                      </div>

                      {/* Table: Version 1 (Horizontal header lines, Title Case) vs Version 2 (Full-bordered header box, ALL CAPS) */}
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', marginBottom: '12px' }}>
                        <thead>
                          <tr
                            style={{
                              borderTop: '1.5px solid #0f172a',
                              borderBottom: '1.5px solid #0f172a',
                              borderLeft: reportVersion === 'Version 2' ? '1.5px solid #0f172a' : 'none',
                              borderRight: reportVersion === 'Version 2' ? '1.5px solid #0f172a' : 'none',
                              backgroundColor: '#ffffff',
                              textAlign: 'left',
                            }}
                          >
                            <th style={{ padding: '5px 6px', fontWeight: 800, width: '42%' }}>TEST</th>
                            <th style={{ padding: '5px 6px', fontWeight: 800, width: '8%', textAlign: 'center' }}>FLAG</th>
                            <th style={{ padding: '5px 6px', fontWeight: 800, width: '18%' }}>VALUE</th>
                            <th style={{ padding: '5px 6px', fontWeight: 800, width: '14%' }}>UNIT</th>
                            <th style={{ padding: '5px 6px', fontWeight: 800, width: '18%' }}>REFERENCE</th>
                          </tr>
                        </thead>
                        <tbody>
                          {panel.parameters.map((param, idx) => {
                            if (param.isHeader) {
                              return (
                                <tr key={idx} style={{ backgroundColor: '#ffffff' }}>
                                  <td
                                    colSpan={5}
                                    style={{
                                      padding: '7px 6px 3px 6px',
                                      fontWeight: 800,
                                      color: '#0f172a',
                                      fontSize: '11px',
                                      textTransform: reportVersion === 'Version 2' ? 'uppercase' : 'none',
                                    }}
                                  >
                                    {reportVersion === 'Version 1' && param.name === param.name.toUpperCase()
                                      ? param.name.toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase())
                                      : param.name}
                                  </td>
                                </tr>
                              );
                            }

                            const isLow = param.flag === 'L';
                            const isHigh = param.flag === 'H';
                            const isHighOrLow = isLow || isHigh;
                            const flagColor = isLow ? '#2563eb' : isHigh ? '#dc2626' : '#1e293b';
                            const flagArrow = isLow ? '↓' : isHigh ? '↑' : '';

                            if (reportVersion === 'Version 1') {
                              return (
                                <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: '#ffffff' }}>
                                  <td style={{ padding: '5px 6px', paddingLeft: param.isSubtest ? '18px' : '6px', color: '#0f172a', fontWeight: param.isSubtest ? 400 : 600 }}>
                                    <div>
                                      {param.name === param.name.toUpperCase()
                                        ? param.name.toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase())
                                        : param.name}
                                    </div>
                                    {param.remark && (
                                      <div style={{ fontSize: '10px', fontWeight: 400, fontStyle: 'italic', color: '#475569', marginTop: '2px' }}>
                                        Remarks: {param.remark}
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ padding: '5px 6px', textAlign: 'center', fontWeight: 800, fontSize: '11px', color: flagColor }}>
                                    {isHighOrLow ? (
                                      <span style={{ color: flagColor }}>
                                        {param.flag} {flagArrow}
                                      </span>
                                    ) : ''}
                                  </td>
                                  <td style={{ padding: '5px 6px', fontWeight: (param.isAbnormal && highlightAbnormal) ? 800 : 400, color: (param.isAbnormal && highlightAbnormal) ? flagColor : '#1e293b' }}>
                                    {param.observed}
                                  </td>
                                  <td style={{ padding: '5px 6px', color: '#475569' }}>
                                    {param.unit}
                                  </td>
                                  <td style={{ padding: '5px 6px', color: '#475569', fontWeight: 400 }}>
                                    {param.reference}
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr
                                key={idx}
                                style={{
                                  borderBottom: '1px solid #f1f5f9',
                                  backgroundColor: '#ffffff',
                                }}
                              >
                                {/* Test Name */}
                                <td style={{ padding: '4px 6px', paddingLeft: param.isSubtest ? '18px' : '6px', color: '#0f172a', fontWeight: param.isSubtest ? 500 : 700 }}>
                                  <div>{param.name}</div>
                                  {param.remark && (
                                    <div style={{ fontSize: '10px', fontWeight: 400, fontStyle: 'italic', color: '#475569', marginTop: '2px' }}>
                                      Remarks: {param.remark}
                                    </div>
                                  )}
                                </td>

                                {/* FLAG (L blue ↓, H red ↑) */}
                                <td style={{ padding: '4px 6px', textAlign: 'center', fontWeight: 800, color: isHighOrLow ? flagColor : 'transparent' }}>
                                  {isHighOrLow ? `${param.flag} ${flagArrow}` : ''}
                                </td>

                                {/* Observed Value */}
                                <td style={{ padding: '4px 6px', fontWeight: (param.isAbnormal && highlightAbnormal) ? 800 : 600, color: (param.isAbnormal && highlightAbnormal) ? flagColor : '#1e293b' }}>
                                  {param.observed}
                                </td>

                                {/* Unit */}
                                <td style={{ padding: '4px 6px', color: '#475569' }}>
                                  {param.unit}
                                </td>

                                {/* Reference Interval */}
                                <td style={{ padding: '4px 6px', color: '#475569', fontWeight: 500 }}>
                                  {param.reference}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>

                      {/* Per-Test Clinical Interpretation at the bottom of its own test section */}
                      {(() => {
                        if (ts?.skipInterpretation) return null;
                        const hasPerTestMap = Object.keys(printLayoutSettings.testInterpretations || {}).length > 0;
                        const rawPanelInterp =
                          (panel.testId && printLayoutSettings.testInterpretations?.[panel.testId]) ||
                          panel.defaultInterpretation ||
                          (!hasPerTestMap && visiblePanels.length === 1 ? interpretation : '');
                        const plain = String(rawPanelInterp || '').replace(/<[^>]*>/g, '').trim();
                        if (!plain) return null;
                        return (
                          <div style={{ marginTop: '8px', padding: reportVersion === 'Version 1' ? '6px 2px' : '8px 10px', backgroundColor: reportVersion === 'Version 1' ? '#ffffff' : '#f8fafc', borderRadius: '4px', border: reportVersion === 'Version 1' ? 'none' : '1px solid #e2e8f0', fontSize: '11px', lineHeight: 1.5, color: '#334155' }}>
                            <strong style={{ display: 'block', marginBottom: '3px', color: '#0f172a', fontWeight: 800 }}>
                              Clinical Interpretation:
                            </strong>
                            <div
                              className="report-interpretation-body"
                              dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(rawPanelInterp) }}
                            />
                          </div>
                        );
                      })()}
                    </div>
                  );
                })
              )}

              {/* Dedicated Notes / Remarks / Advice */}
              {(() => {
                const entries = Object.values(printLayoutSettings.groupNotes || {});
                const notesList = entries.map((e) => e.notes?.trim()).filter(Boolean);
                const remarksList = entries.map((e) => e.remarks?.trim()).filter(Boolean);
                const adviceList = entries.map((e) => e.advice?.trim()).filter(Boolean);
                if (notesList.length === 0 && remarksList.length === 0 && adviceList.length === 0) return null;
                return (
                  <div style={{ marginTop: '10px', fontSize: '11px', lineHeight: 1.5, color: '#334155', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {notesList.length > 0 && <div><strong>Notes:</strong> {notesList.join(' | ')}</div>}
                    {remarksList.length > 0 && <div><strong>Remarks:</strong> {remarksList.join(' | ')}</div>}
                    {adviceList.length > 0 && <div><strong>Advice:</strong> {adviceList.join(' | ')}</div>}
                  </div>
                );
              })()}

              {/* Legacy fallback Clinical Interpretation (only for multi-test reports saved before per-test interpretations) */}
              {Object.keys(printLayoutSettings.testInterpretations || {}).length === 0 &&
                visiblePanels.length > 1 &&
                visiblePanels.every((p) => !p.defaultInterpretation) &&
                interpretation &&
                !shouldSkipInterpretation && (
                <div style={{ marginTop: '12px', padding: reportVersion === 'Version 1' ? '6px 2px' : '10px 12px', backgroundColor: reportVersion === 'Version 1' ? '#ffffff' : '#f8fafc', borderRadius: '4px', border: reportVersion === 'Version 1' ? 'none' : '1px solid #e2e8f0', fontSize: '11px', lineHeight: 1.5, color: '#334155' }}>
                  <strong style={{ display: 'block', marginBottom: '4px', color: '#0f172a', fontWeight: 800 }}>
                    Clinical Interpretation:
                  </strong>
                  <div
                    className="report-interpretation-body"
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(interpretation) }}
                  />
                </div>
              )}
            </>
          );
        })()}

        {/* Centered End Marker */}
        <div style={{ textAlign: 'center', fontSize: '11px', fontWeight: 600, color: '#64748b', margin: '24px 0 28px 0', letterSpacing: '0.05em' }}>
          ~~~ End of report ~~~
        </div>

        {showSignatures && isAuthorized && (
          <div style={{ marginTop: '14px', borderTop: '1px solid #cbd5e1', paddingTop: '8px', fontSize: '11px' }}>
            Authorized report
          </div>
        )}

        {/* NABL Quality Footer Disclaimer */}
        <div style={{ marginTop: '16px', paddingTop: '6px', borderTop: '1px solid #e2e8f0', fontSize: '8px', color: '#94a3b8', textAlign: 'center', lineHeight: 1.4 }}>
          Results pertain only to the specimen tested. Please correlate clinically.
        </div>

        {/* CLINIC OFFICIAL LETTERHEAD FOOTER (Rendered when withLetterhead = true and letterhead image uploaded) */}
        {withLetterhead && (() => {
          let lhCfg: any = {};
          try {
            lhCfg = clinic?.letterheadConfig ? JSON.parse(clinic.letterheadConfig) : {};
          } catch {}
          const lhImage = lhCfg.imageUrl || clinic?.logoUrl || '';
          if (!lhImage || lhMarginsMm.footerMm <= 0) return null;
          return (
            <div style={{ marginTop: '14px', width: '100%', overflow: 'hidden' }}>
              <img
                src={lhImage}
                alt={clinic?.clinicName || 'Laboratory Letterhead Footer'}
                style={{
                  width: '100%',
                  height: `${Math.max(40, Math.round(lhMarginsMm.footerMm * 3.78))}px`,
                  objectFit: 'cover',
                  objectPosition: 'bottom center',
                  display: 'block',
                }}
              />
            </div>
          );
        })()}
      </div>
    </div>
  );
};
