import React, { useState, useEffect } from 'react';
import './styles/base/global.css';
import { MasterAppShell } from './components/layouts/MasterAppShell';

// Standalone & Core Pages
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { NewBillPage } from './pages/cases/NewBillPage';
import { PrintableBillPage } from './pages/cases/PrintableBillPage';
import { CasesLedgerPage } from './pages/cases/CasesLedgerPage';
import { EnterResultsPage } from './pages/lab/EnterResultsPage';
import { ReportViewerPage } from './pages/lab/ReportViewerPage';
import { SettingsPage } from './pages/settings/SettingsPage';

// Business Pages
import { DailyBusinessPage } from './pages/business/DailyBusinessPage';
import { ExpensesPage } from './pages/business/ExpensesPage';
import { DueReportsPage } from './pages/business/DueReportsPage';
import { ActivitiesPage } from './pages/business/ActivitiesPage';
import { ReferralBusinessPage } from './pages/business/ReferralBusinessPage';
import { CaseWiseReportPage } from './pages/business/CaseWiseReportPage';
import { BusinessAnalysisPage } from './pages/business/BusinessAnalysisPage';
import { DataExportPage } from './pages/business/DataExportPage';

// Cases Pages
import { OutsourceCasesPage } from './pages/cases/OutsourceCasesPage';
import { CTScanCasesPage } from './pages/cases/CTScanCasesPage';
import { PatientsPage } from './pages/manage/PatientsPage';
import { PatientProfilePage } from './pages/manage/PatientProfilePage';
import { TransactionsPage } from './pages/cases/TransactionsPage';
import { DoctorsPage } from './pages/manage/DoctorsPage';
import { AgentsPage } from './pages/manage/AgentsPage';

// Lab Pages
import { TodayReportsPage } from './pages/lab/TodayReportsPage';
import { SearchReportsPage } from './pages/lab/SearchReportsPage';
import { PackagesPage } from './pages/manage/PackagesPage';
import { TestPanelsPage } from './pages/manage/TestPanelsPage';
import { TestCategoriesPage } from './pages/manage/TestCategoriesPage';
import { TestMasterPage } from './pages/manage/TestMasterPage';
import { RatelistPage } from './pages/manage/RatelistPage';
import { InterpretationsPage } from './pages/lab/InterpretationsPage';
import { InterpretationsLibraryPage } from './pages/lab/InterpretationsLibraryPage';
import { LabTestsLibraryPage } from './pages/manage/LabTestsLibraryPage';
import { LabTestViewPage } from './pages/lab/LabTestViewPage';
import { LabTestEditPage } from './pages/lab/LabTestEditPage';
import { TestCountsPage } from './pages/lab/TestCountsPage';
import { AnalyzersPage } from './pages/lab/AnalyzersPage';

// USG Pages
import { USGWorklistPage } from './pages/lab/USGWorklistPage';
import { USGReportsPage } from './pages/lab/USGReportsPage';
import { USGTemplatesPage } from './pages/lab/USGTemplatesPage';
import { USGSignaturesPage } from './pages/lab/USGSignaturesPage';

// Digital X-Ray Pages
import { XRayWorklistPage } from './pages/lab/XRayWorklistPage';
import { XRayReportsPage } from './pages/lab/XRayReportsPage';
import { XRayTemplatesPage } from './pages/lab/XRayTemplatesPage';
import { XRaySignaturesPage } from './pages/lab/XRaySignaturesPage';

// Manage Pages
import { BrowserSecurityPage } from './pages/manage/BrowserSecurityPage';
import { EmployeeLoginsPage } from './pages/manage/EmployeeLoginsPage';
import { DoctorAccessPage } from './pages/manage/DoctorAccessPage';

// Atoms & Security
import { Card } from './components/atoms/Card';
import { Button } from './components/atoms/Button';
import { CheckCircle2 } from 'lucide-react';
import { LoginPage } from './pages/auth/LoginPage';
import { LandingPage } from './pages/public/LandingPage';
import { SharedReportPage } from './pages/public/SharedReportPage';
import { TerminalLockModal } from './components/organisms/modals/TerminalLockModal';
import { authApi, getAuthToken, clearAuthToken } from './services/api';

const pathToScreen: Record<string, string> = {
  '/': 'landing',
  '/home': 'landing',
  '/landing': 'landing',
  '/login': 'login',
  '/shared-report': 'shared_report',
  '/dashboard': 'dashboard',
  '/business/daily': 'daily_business',
  '/business/expenses': 'expenses',
  '/business/due-reports': 'due_reports',
  '/business/activities': 'activities',
  '/business/referral': 'referral_business',
  '/business/case-wise': 'case_wise_report',
  '/business/analysis': 'business_analysis',
  '/business/export': 'data_export',
  '/cases/new': 'new_bill',
  '/cases/bills': 'cases_ledger',
  '/cases/ledger': 'cases_ledger',
  '/cases/outsource': 'outsource',
  '/cases/ct-scan': 'ct_scan',
  '/manage/patients': 'patients',
  '/cases/transactions': 'transactions',
  '/manage/doctors': 'doctors',
  '/manage/agents': 'agents',
  '/lab/today': 'today_reports',
  '/lab/search': 'search_reports',
  '/manage/packages': 'packages',
  '/manage/panels': 'test_panels',
  '/manage/categories': 'test_categories',
  '/manage/tests': 'test_master',
  '/manage/tests/library': 'lab_tests_library',
  '/lab_tests_library': 'lab_tests_library',
  '/manage/ratelist': 'ratelist',
  '/setup/ratelist': 'ratelist',
  '/lab/interpretations': 'interpretations',
  '/lab/interpretations/library': 'interpretations_library',
  '/lab/test-counts': 'test_counts',
  '/lab/analyzers': 'analyzers',
  '/usg/today': 'usg_today',
  '/usg/search': 'usg_reports',
  '/usg/templates': 'usg_templates',
  '/usg/signatures': 'usg_signatures',
  '/xray/today': 'xray_today',
  '/xray/search': 'xray_reports',
  '/xray/templates': 'xray_templates',
  '/xray/signatures': 'xray_signatures',
  '/manage/security': 'browser_security',
  '/manage/employees': 'employee_login',
  '/manage/doctor-access': 'doctor_access',
  '/cases/bill-print': 'printable_bill',
  '/lab/report-view': 'report_viewer',
  '/lab/enter-results': 'enter_results',
  '/settings': 'settings',
};

const screenToPath: Record<string, string> = {
  landing: '/',
  login: '/login',
  dashboard: '/dashboard',
  daily_business: '/business/daily',
  expenses: '/business/expenses',
  due_reports: '/business/due-reports',
  activities: '/business/activities',
  referral_business: '/business/referral',
  case_wise_report: '/business/case-wise',
  business_analysis: '/business/analysis',
  data_export: '/business/export',
  new_bill: '/cases/new',
  cases_ledger: '/cases/bills',
  outsource: '/cases/outsource',
  ct_scan: '/cases/ct-scan',
  patients: '/manage/patients',
  transactions: '/cases/transactions',
  doctors: '/manage/doctors',
  agents: '/manage/agents',
  today_reports: '/lab/today',
  search_reports: '/lab/search',
  packages: '/manage/packages',
  test_panels: '/manage/panels',
  test_categories: '/manage/categories',
  test_master: '/manage/tests',
  lab_tests_library: '/lab_tests_library',
  view_lab_test: '/lab_tests',
  edit_lab_test: '/lab_tests/edit',
  ratelist: '/manage/ratelist',
  interpretations: '/lab/interpretations',
  interpretations_library: '/lab/interpretations/library',
  test_counts: '/lab/test-counts',
  analyzers: '/lab/analyzers',
  usg_today: '/usg/today',
  usg_reports: '/usg/search',
  usg_templates: '/usg/templates',
  usg_signatures: '/usg/signatures',
  xray_today: '/xray/today',
  xray_reports: '/xray/search',
  xray_templates: '/xray/templates',
  xray_signatures: '/xray/signatures',
  browser_security: '/manage/security',
  employee_login: '/manage/employees',
  doctor_access: '/manage/doctor-access',
  printable_bill: '/cases/bill-print',
  modify_bill: '/cases/modify-bill',
  report_viewer: '/lab/report-view',
  enter_results: '/lab/enter-results',
  settings: '/settings',
};

// Path mapping helper for exact and dynamic LIS routes
const resolvePathToScreen = (rawPath: string): { screen: string; caseId?: string } => {
  const path = rawPath.replace(/\/$/, '') || '/';

  // Match Labsmart interpretations routes: /:orgId/interpretations_library or /interpretations_library
  if (path.match(/(?:\/\d+)?\/interpretations_library/i)) {
    return { screen: 'interpretations_library' };
  }
  if (path.match(/(?:\/\d+)?\/interpretations/i)) {
    return { screen: 'interpretations' };
  }

  // Match Labsmart test panels routes: /:orgId/lab_test_panels or /lab_test_panels
  if (path.match(/(?:\/\d+)?\/lab_test_panels$/i)) {
    return { screen: 'test_panels' };
  }

  // Match Labsmart test library routes: /:orgId/lab_tests_library or /lab_tests_library
  if (path.match(/(?:\/\d+)?\/lab_tests_library/i)) {
    return { screen: 'lab_tests_library' };
  }
  // Match Labsmart test routes: /:orgId/lab_tests or /lab_tests
  if (path.match(/(?:\/\d+)?\/lab_tests$/i)) {
    return { screen: 'test_master' };
  }

  // Match Labsmart test routes: /:orgId/lab_tests/:id/edit or /lab_tests/:id/edit
  const testEditMatch = path.match(/(?:\/\d+)?\/lab_tests\/([^/]+)\/edit/i);
  if (testEditMatch) {
    if (testEditMatch[1]) {
      localStorage.setItem('labsmart_active_test_id', decodeURIComponent(testEditMatch[1]));
    }
    return { screen: 'edit_lab_test' };
  }
  // Match Labsmart test routes: /:orgId/lab_tests/:id or /lab_tests/:id
  const testViewMatch = path.match(/(?:\/\d+)?\/lab_tests\/([^/]+)/i);
  if (testViewMatch) {
    if (testViewMatch[1]) {
      localStorage.setItem('labsmart_active_test_id', decodeURIComponent(testViewMatch[1]));
    }
    return { screen: 'view_lab_test' };
  }

  // 1. Match Labsmart v2 report routes:
  // /lab_reports/:id/v2 or /:orgId/lab_reports/:id/v2 or /lab_reports/:id or /:orgId/lab_reports/:id
  const reportMatch = path.match(/(?:\/\d+)?\/lab_reports\/([^/]+)(?:\/v2)?/i);
  if (reportMatch) {
    const reportCaseId = reportMatch[1];
    if (reportCaseId) {
      localStorage.setItem('labsmart_active_case_id', reportCaseId);
    }
    return { screen: 'report_viewer', caseId: reportCaseId };
  }

  // 2. Match exact routes
  const matched = pathToScreen[path];
  if (matched) return { screen: matched };

  return { screen: 'landing' };
};

export function App() {
  const [activeScreen, setActiveScreenState] = useState<string>(() => {
    const { screen } = resolvePathToScreen(window.location.pathname);
    return screen;
  });

  const [activeCaseId, setActiveCaseId] = useState<string>(() => localStorage.getItem('labsmart_active_case_id') || '');
  const [editingBillCaseId, setEditingBillCaseId] = useState<string>('');

  const setActiveScreen = (screen: string) => {
    if (screen === 'enter_results' || screen === 'report_viewer' || screen === 'printable_bill') {
      const storedCaseId = localStorage.getItem('labsmart_active_case_id') || '';
      if (storedCaseId) {
        setActiveCaseId(storedCaseId);
      }
    }
    setActiveScreenState(screen);
    const activeTestId = localStorage.getItem('labsmart_active_test_id') || '6228737';
    let targetPath = screenToPath[screen] || '/';
    if (screen === 'view_lab_test') {
      targetPath = `/37749971/lab_tests/${activeTestId}`;
    } else if (screen === 'edit_lab_test') {
      targetPath = `/37749971/lab_tests/${activeTestId}/edit`;
    }
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const handleReportBack = () => {
    const returnTo = localStorage.getItem('labsmart_report_return_to');
    localStorage.removeItem('labsmart_report_return_to');
    if (returnTo === 'printable_bill') {
      setActiveScreen('printable_bill');
    } else if (returnTo === 'cases_ledger') {
      setActiveScreen('cases_ledger');
    } else if (returnTo === 'today_reports') {
      setActiveScreen('today_reports');
    } else if (returnTo === 'search_reports') {
      setActiveScreen('search_reports');
    } else {
      setActiveScreen('search_reports');
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const { screen } = resolvePathToScreen(window.location.pathname);
      setActiveScreenState(screen);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => !!getAuthToken());
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);

  // Authenticated user session validation & URL token handling
  useEffect(() => {
    const checkSession = async () => {
      // 1. Check for email verification token in URL
      const urlParams = new URLSearchParams(window.location.search);
      const verifyToken = urlParams.get('verify_token');
      if (verifyToken) {
        try {
          const verifyRes = await authApi.verifyEmail(verifyToken);
          if (verifyRes.success) {
            alert('Your email address has been successfully verified! You can now receive reports and notifications.');
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        } catch (err) {
          console.error('Email verification check failed:', err);
        }
      }

      // 2. Validate session token with backend /auth/me
      const token = getAuthToken();
      if (!token) {
        setIsAuthenticated(false);
        setIsCheckingAuth(false);
        return;
      }

      try {
        const meRes = await authApi.me();
        if (meRes.success && meRes.data) {
          setCurrentUser(meRes.data);
          setIsAuthenticated(true);
          setIsLocked(meRes.data.isTerminalLocked || false);
        } else {
          clearAuthToken();
          setIsAuthenticated(false);
          setCurrentUser(null);
        }
      } catch (err) {
        console.error('Session validation error:', err);
        clearAuthToken();
        setIsAuthenticated(false);
        setCurrentUser(null);
      } finally {
        setIsCheckingAuth(false);
      }
    };

    checkSession();
  }, []);

  const handleLoginSuccess = (user: any, _token: string) => {
    setCurrentUser(user);
    setIsAuthenticated(true);
    setIsLocked(user.isTerminalLocked || false);
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    } finally {
      clearAuthToken();
      setIsAuthenticated(false);
      setCurrentUser(null);
      setIsLocked(false);
    }
  };

  const handleLockTerminal = async () => {
    try {
      await authApi.lockTerminal();
    } catch {
      // fallback
    }
    setIsLocked(true);
  };

  const handleUnlockTerminal = () => {
    setIsLocked(false);
  };

  // Keyboard shortcut listener: Alt+N for New Bill
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setActiveScreen('new_bill');
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);


  const renderActiveScreen = () => {
    switch (activeScreen) {
      // 0. PUBLIC SCREENS
      case 'landing':
        return (
          <LandingPage
            onOpenLogin={() => setActiveScreen('login')}
            onOpenDashboard={() => setActiveScreen('dashboard')}
            currentUser={currentUser}
          />
        );

      // 1. STANDALONE SCREENS
      case 'dashboard':
        return (
          <DashboardPage
            onNavigateNewBill={() => setActiveScreen('new_bill')}
            onNavigateDailyBusiness={() => setActiveScreen('daily_business')}
            onNavigateExpenses={() => setActiveScreen('expenses')}
            onNavigateViewReport={() => setActiveScreen('report_viewer')}
            onNavigateDueReports={() => setActiveScreen('due_reports')}
            onNavigateTransactions={() => setActiveScreen('transactions')}
            onNavigateEmployeeLogins={() => setActiveScreen('employee_login')}
            onNavigateBrowserSecurity={() => setActiveScreen('browser_security')}
            onNavigateDoctorPortal={() => setActiveScreen('doctor_access')}
            onNavigatePrintableBill={() => setActiveScreen('printable_bill')}
            onNavigateActivities={() => setActiveScreen('activities')}
          />
        );

      case 'new_bill':
        return (
          <NewBillPage
            onSaveAndEnterResults={() => {
              const latestId = localStorage.getItem('labsmart_active_case_id') || '';
              if (latestId) setActiveCaseId(latestId);
              setActiveScreen('enter_results');
            }}
            onSaveAndPrintBill={() => {
              const latestId = localStorage.getItem('labsmart_active_case_id') || '';
              if (latestId) setActiveCaseId(latestId);
              setActiveScreen('printable_bill');
            }}
          />
        );

      case 'modify_bill':
        return (
          <NewBillPage
            editCaseId={editingBillCaseId || activeCaseId || localStorage.getItem('labsmart_active_case_id') || ''}
            onSaveAndEnterResults={() => {
              const latestId = localStorage.getItem('labsmart_active_case_id') || '';
              if (latestId) setActiveCaseId(latestId);
              setEditingBillCaseId('');
              setActiveScreen('enter_results');
            }}
            onSaveAndPrintBill={() => {
              const latestId = localStorage.getItem('labsmart_active_case_id') || '';
              if (latestId) setActiveCaseId(latestId);
              setEditingBillCaseId('');
              setActiveScreen('printable_bill');
            }}
          />
        );

      case 'getting_started':
        return (
          <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
            <h2 className="h1-title" style={{ marginBottom: '8px' }}>Getting Started with Labsmart</h2>
            <p className="text-muted" style={{ marginBottom: '24px' }}>
              Welcome to Labsmart LIS Cloud Edition. Follow these 4 quick steps to configure your laboratory.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {[
                { title: '1. Configure Laboratory Profile & Letterhead', desc: 'Add clinic address, registration number, and custom letterhead margins.', completed: true, action: 'Edit Setup', target: 'settings' },
                { title: '2. Register Referring Doctors', desc: 'Add local consulting doctors and set referral incentive percentages.', completed: true, action: 'View Doctors', target: 'doctors' },
                { title: '3. Review Diagnostic Test Database', desc: 'Verify test prices, sample tube containers, and normal ranges for your region.', completed: true, action: 'Open Test Master', target: 'test_master' },
                { title: '4. Register Your First Patient Bill', desc: 'Create a case, add Complete Blood Count (CBC), and print an invoice receipt.', completed: true, action: 'Create New Bill', target: 'new_bill' },
              ].map((step, idx) => (
                <Card key={idx} style={{ padding: '20px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <CheckCircle2 size={24} color="#15803d" />
                      <div>
                        <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>{step.title}</h3>
                        <p className="text-muted" style={{ fontSize: '13px', marginTop: '2px', marginBottom: 0 }}>{step.desc}</p>
                      </div>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => setActiveScreen(step.target)}>
                      {step.action}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        );

      // 2. BUSINESS GROUP
      case 'daily_business':
        return <DailyBusinessPage />;

      case 'expenses':
        return <ExpensesPage />;

      case 'due_reports':
        return <DueReportsPage />;

      case 'activities':
        return <ActivitiesPage />;

      case 'referral_business':
        return <ReferralBusinessPage />;

      case 'case_wise_report':
        return <CaseWiseReportPage />;

      case 'business_analysis':
        return <BusinessAnalysisPage />;

      case 'data_export':
        return <DataExportPage />;

      // 3. CASES GROUP
      case 'cases_ledger':
        return (
          <CasesLedgerPage
            onNavigateNewBill={() => setActiveScreen('new_bill')}
            onNavigateViewReport={() => setActiveScreen('report_viewer')}
            onNavigateEnterResults={() => setActiveScreen('enter_results')}
            onNavigatePrintBill={() => setActiveScreen('printable_bill')}
          />
        );

      case 'outsource':
        return <OutsourceCasesPage />;

      case 'ct_scan':
        return <CTScanCasesPage />;

      case 'patients':
        return (
          <PatientsPage
            onNavigateNewBill={() => setActiveScreen('new_bill')}
            onNavigateViewBill={(cId) => {
              if (cId) setActiveCaseId(cId);
              setActiveScreen('printable_bill');
            }}
            onNavigateViewReport={(cId) => {
              if (cId) setActiveCaseId(cId);
              setActiveScreen('enter_results');
            }}
          />
        );

      case 'transactions':
        return <TransactionsPage onNavigatePrintBill={() => setActiveScreen('printable_bill')} />;

      case 'doctors':
        return <DoctorsPage />;

      case 'agents':
        return <AgentsPage />;

      // 4. LAB GROUP
      case 'today_reports':
        return (
          <TodayReportsPage
            onNavigateEnterResults={(cId?: string, reg?: string) => {
              const targetId = cId || localStorage.getItem('labsmart_active_case_id') || '';
              const targetReg = reg || localStorage.getItem('labsmart_active_bill_number') || '995';
              setActiveCaseId(targetId);
              localStorage.setItem('labsmart_active_case_id', targetId);
              if (targetReg) localStorage.setItem('labsmart_active_bill_number', targetReg);
              localStorage.setItem('labsmart_report_return_to', 'today_reports');
              setActiveScreen('enter_results');
            }}
            onNavigateViewReport={(cId?: string, reg?: string) => {
              const targetId = cId || localStorage.getItem('labsmart_active_case_id') || '';
              const targetReg = reg || localStorage.getItem('labsmart_active_bill_number') || '995';
              setActiveCaseId(targetId);
              localStorage.setItem('labsmart_active_case_id', targetId);
              if (targetReg) localStorage.setItem('labsmart_active_bill_number', targetReg);
              localStorage.setItem('labsmart_report_return_to', 'today_reports');
              setActiveScreen('report_viewer');
            }}
            onNavigateNewBill={() => setActiveScreen('new_bill')}
            onNavigateSearchReports={() => setActiveScreen('search_reports')}
            onNavigateTestCounts={() => setActiveScreen('test_counts')}
          />
        );

      case 'search_reports':
        return (
          <SearchReportsPage
            onNavigateViewReport={(cId?: string, reg?: string) => {
              if (cId) {
                setActiveCaseId(cId);
                localStorage.setItem('labsmart_active_case_id', cId);
              }
              if (reg) localStorage.setItem('labsmart_active_bill_number', reg);
              localStorage.setItem('labsmart_report_return_to', 'search_reports');
              setActiveScreen('report_viewer');
            }}
            onNavigateEnterResults={(cId?: string, reg?: string) => {
              if (cId) {
                setActiveCaseId(cId);
                localStorage.setItem('labsmart_active_case_id', cId);
              }
              if (reg) localStorage.setItem('labsmart_active_bill_number', reg);
              localStorage.setItem('labsmart_report_return_to', 'search_reports');
              setActiveScreen('enter_results');
            }}
          />
        );

      case 'packages':
        return <PackagesPage onNavigate={(screen) => setActiveScreen(screen)} />;

      case 'test_panels':
        return <TestPanelsPage onNavigate={(screen) => setActiveScreen(screen)} />;

      case 'test_categories':
        return (
          <TestCategoriesPage
            onNavigateTestDatabaseWithCategory={(catName) => {
              localStorage.setItem('labsmart_selected_category', catName);
              setActiveScreen('test_master');
            }}
          />
        );

      case 'test_master':
        return <TestMasterPage onNavigate={(screen) => setActiveScreen(screen)} />;

      case 'lab_tests_library':
        return (
          <LabTestsLibraryPage
            onNavigate={(screen) => setActiveScreen(screen)}
            onBack={() => setActiveScreen('test_master')}
          />
        );

      case 'ratelist':
        return <RatelistPage />;

      case 'interpretations':
        return <InterpretationsPage onNavigate={(screen) => setActiveScreen(screen)} />;

      case 'interpretations_library':
        return (
          <InterpretationsLibraryPage
            onNavigate={(screen) => setActiveScreen(screen)}
            onBack={() => setActiveScreen('interpretations')}
          />
        );

      case 'view_lab_test':
        return (
          <LabTestViewPage
            testId={localStorage.getItem('labsmart_active_test_id') || '6228737'}
            onNavigate={(screen) => setActiveScreen(screen)}
            onEdit={(id) => {
              if (id) localStorage.setItem('labsmart_active_test_id', id);
              setActiveScreen('edit_lab_test');
            }}
          />
        );

      case 'edit_lab_test':
        return (
          <LabTestEditPage
            testId={localStorage.getItem('labsmart_active_test_id') || '6228737'}
            onNavigate={(screen) => setActiveScreen(screen)}
            onSaved={() => setActiveScreen('view_lab_test')}
          />
        );

      case 'test_counts':
        return <TestCountsPage />;

      case 'analyzers':
        return <AnalyzersPage />;

      // 5. USG GROUP
      case 'usg_today':
        return <USGWorklistPage onNavigateNewBill={() => setActiveScreen('new_bill')} />;

      case 'usg_reports':
        return <USGReportsPage />;

      case 'usg_templates':
        return <USGTemplatesPage />;

      case 'usg_signatures':
        return <USGSignaturesPage />;

      // 6. DIGITAL X-RAY GROUP
      case 'xray_today':
        return <XRayWorklistPage onNavigateNewBill={() => setActiveScreen('new_bill')} />;

      case 'xray_reports':
        return <XRayReportsPage />;

      case 'xray_templates':
        return <XRayTemplatesPage />;

      case 'xray_signatures':
        return <XRaySignaturesPage />;

      // 7. MANAGE GROUP
      case 'browser_security':
        return <BrowserSecurityPage />;

      case 'employee_login':
        return <EmployeeLoginsPage />;

      case 'doctor_access':
        return <DoctorAccessPage />;

      case 'settings':
        return <SettingsPage />;

      // CORE SUB-VIEWS
      case 'printable_bill':
        return (
          <PrintableBillPage
            caseId={activeCaseId || localStorage.getItem('labsmart_active_case_id') || ''}
            onBack={() => setActiveScreen('new_bill')}
            onNavigateModifyBill={() => {
              const id = activeCaseId || localStorage.getItem('labsmart_active_case_id') || '';
              setEditingBillCaseId(id);
              setActiveScreen('modify_bill');
            }}
            onNavigateEnterResults={() => setActiveScreen('enter_results')}
            onNavigateViewLabReport={() => setActiveScreen('report_viewer')}
          />
        );

      case 'patient_profile':
        return (
          <PatientProfilePage
            onBack={() => setActiveScreen('patients')}
            onEditProfile={() => setActiveScreen('printable_bill')}
            onAddCase={() => setActiveScreen('new_bill')}
            onViewBill={() => setActiveScreen('printable_bill')}
            onViewReport={() => setActiveScreen('report_viewer')}
          />
        );

      case 'enter_results':
        return (
          <EnterResultsPage
            caseId={activeCaseId || localStorage.getItem('labsmart_active_case_id') || ''}
            onSelectCase={setActiveCaseId}
            onBack={handleReportBack}
            onViewReport={() => setActiveScreen('report_viewer')}
          />
        );

      case 'report_viewer':
        return (
          <ReportViewerPage
            caseId={activeCaseId || localStorage.getItem('labsmart_active_case_id') || ''}
            onSelectCase={setActiveCaseId}
            onBack={handleReportBack}
            onNavigateEditResults={() => setActiveScreen('enter_results')}
          />
        );

      default:
        return (
          <Card title="Laboratory Information System">
            <p className="text-muted">Screen active and verified.</p>
          </Card>
        );
    }
  };

  // Loading check
  if (isCheckingAuth) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0b1329',
        color: '#ffffff',
        fontFamily: 'sans-serif'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>Aastha Polyclinic & Diagnostic Centre</div>
          <div style={{ fontSize: '13px', color: '#94a3b8' }}>Loading clinical session...</div>
        </div>
      </div>
    );
  }

  // 1. Landing Page (Publicly accessible to everyone)
  if (activeScreen === 'landing') {
    return (
      <LandingPage
        onOpenLogin={() => setActiveScreen('login')}
        onOpenDashboard={() => setActiveScreen('dashboard')}
        currentUser={currentUser}
      />
    );
  }

  if (activeScreen === 'shared_report') return <SharedReportPage />;

  // 2. Login Page
  if (activeScreen === 'login') {
    return (
      <LoginPage
        onLoginSuccess={(user, token) => {
          handleLoginSuccess(user, token);
          setActiveScreen('dashboard');
        }}
        onBackToHome={() => setActiveScreen('landing')}
      />
    );
  }

  // 3. Unauthenticated access to protected LIS routes
  if (!isAuthenticated) {
    return (
      <LoginPage
        onLoginSuccess={(user, token) => {
          handleLoginSuccess(user, token);
          setActiveScreen('dashboard');
        }}
        onBackToHome={() => setActiveScreen('landing')}
      />
    );
  }

  return (
    <>
      <MasterAppShell
        activeScreen={activeScreen}
        onNavigate={(id) => setActiveScreen(id)}
        onLogout={handleLogout}
        onLockTerminal={handleLockTerminal}
        currentUser={currentUser}
      >
        {renderActiveScreen()}
      </MasterAppShell>

      {/* Terminal Lock Overlay Modal */}
      {isLocked && (
        <TerminalLockModal
          user={currentUser}
          onUnlock={handleUnlockTerminal}
          onSignOut={handleLogout}
        />
      )}
    </>
  );
}


export default App;
