import React, { useState, useEffect } from 'react';
import { Card } from '../../components/atoms/Card';
import { Button } from '../../components/atoms/Button';
import { Input } from '../../components/atoms/Input';
import { Badge } from '../../components/atoms/Badge';
import { Building, Sliders, MessageSquare, Barcode, Shield, Lock, CreditCard, Save, Check, Sparkles, Clock, ArrowUpRight, X, QrCode, FileCheck, ClipboardCheck, ShieldAlert, Star } from 'lucide-react';
import { subscriptionApi, settingsApi } from '../../services/api';
import { ALL_LABSMART_TESTS } from '../manage/allLabsmartTestsData';

const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const CASE_TYPE_OPTIONS = [
  { id: 'LabCase', label: 'Lab case' },
  { id: 'UsgCase', label: 'Usg case' },
  { id: 'DigitalXrayCase', label: 'Digital xray case' },
  { id: 'XrayCase', label: 'Xray case' },
  { id: 'OutsourceLabCase', label: 'Outsource lab case' },
  { id: 'EcgCase', label: 'Ecg case' },
  { id: 'CtScanCase', label: 'Ct scan case' },
  { id: 'MriCase', label: 'Mri case' },
  { id: 'EpsCase', label: 'Eps case' },
  { id: 'OpgCase', label: 'Opg case' },
  { id: 'CardiologyCase', label: 'Cardiology case' },
  { id: 'EegCase', label: 'Eeg case' },
  { id: 'MammographyCase', label: 'Mammography case' },
];

type SettingsTabId = 'branch' | 'letterhead' | 'sms' | 'barcodes' | 'roles' | 'security' | 'plan' | 'kyc' | 'proofread' | 'policy' | 'reviews';

export const SettingsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    const requested = localStorage.getItem('labsmart_settings_tab') as SettingsTabId | null;
    if (requested) {
      localStorage.removeItem('labsmart_settings_tab');
      return requested;
    }
    return 'branch';
  });

  // Branch Profile State
  const [labName, setLabName] = useState('Aastha Multispeciality Polyclinic');
  const [regNo, setRegNo] = useState('DL-GGM-LAB-98102');
  const [phone, setPhone] = useState('+91 98765 43210');
  const [address, setAddress] = useState('104, Medical Enclave, Sector 14');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('Gurugram');
  const [postalCode, setPostalCode] = useState('122001');
  const [stateName, setStateName] = useState('Haryana');
  const [enabledCaseTypes, setEnabledCaseTypes] = useState<Record<string, boolean>>({
    LabCase: true, UsgCase: true, DigitalXrayCase: true, XrayCase: true, OutsourceLabCase: true,
    EcgCase: true, CtScanCase: true, MriCase: true, EpsCase: false, OpgCase: false,
    CardiologyCase: false, EegCase: false, MammographyCase: false,
  });

  // Case Reg No. & Sample Tracking
  const [regNoAlias, setRegNoAlias] = useState('AMC');
  const [regNoStart, setRegNoStart] = useState('1001');
  const [useUhid, setUseUhid] = useState(true);

  // KYC State
  const [kycOwnerName, setKycOwnerName] = useState('');
  const [kycOwnerMobile, setKycOwnerMobile] = useState('');
  const [kycDocsNote, setKycDocsNote] = useState('');

  // Lab Policy State
  const [reportModificationWindow, setReportModificationWindow] = useState('1 month');

  // Proofread Filter
  const [proofreadCategory, setProofreadCategory] = useState('Haematology');
  const [proofreadSearch, setProofreadSearch] = useState('');

  // Google Review Builder
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // Letterhead State
  const [headerMargin, setHeaderMargin] = useState<number>(45);
  const [footerMargin, setFooterMargin] = useState<number>(30);
  const [watermark, setWatermark] = useState<boolean>(true);

  // Subscription & Billing State
  const [subscriptionData, setSubscriptionData] = useState<any>(null);
  const [plansList, setPlansList] = useState<any[]>([]);
  const [showUpgradeModal, setShowUpgradeModal] = useState<boolean>(false);
  const [selectedPlanTier, setSelectedPlanTier] = useState<string>('PROFESSIONAL');
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('ANNUAL');
  const [paymentMethod, setPaymentMethod] = useState<string>('DIRECT_UPI');
  const [isSubscribing, setIsSubscribing] = useState<boolean>(false);
  const [subscriptionSuccessMsg, setSubscriptionSuccessMsg] = useState<string>('');

  const loadSubscription = async () => {
    try {
      const [curRes, plansRes] = await Promise.all([
        subscriptionApi.getCurrent(),
        subscriptionApi.getPlans()
      ]);
      if (curRes.success && curRes.data) {
        setSubscriptionData(curRes.data);
      }
      if (plansRes.success && plansRes.data) {
        setPlansList(plansRes.data);
      }
    } catch (err) {
      console.error('Failed to fetch subscription details:', err);
    }
  };

  useEffect(() => {
    loadSubscription();
    settingsApi.getSettings().then((res) => {
      const s = res?.data;
      if (s) {
        if (s.clinicName) setLabName(s.clinicName);
        if (s.registrationNo) setRegNo(s.registrationNo);
        if (s.phone) setPhone(s.phone);
        if (s.address) setAddress(s.address);
        if (s.addressLine2 !== undefined && s.addressLine2 !== null) setAddressLine2(s.addressLine2);
        if (s.city) setCity(s.city);
        if (s.postalCode) setPostalCode(s.postalCode);
        if (s.stateName) setStateName(s.stateName);
        if (s.enabledCaseTypes) {
          try {
            const parsed = typeof s.enabledCaseTypes === 'string' ? JSON.parse(s.enabledCaseTypes) : s.enabledCaseTypes;
            if (Array.isArray(parsed)) {
              const map: Record<string, boolean> = {};
              CASE_TYPE_OPTIONS.forEach((ct) => { map[ct.id] = parsed.includes(ct.id); });
              setEnabledCaseTypes(map);
            } else if (parsed && typeof parsed === 'object') {
              setEnabledCaseTypes(parsed);
            }
          } catch { }
        }
        if (s.headerMarginMm !== undefined) setHeaderMargin(s.headerMarginMm);
        if (s.footerMarginMm !== undefined) setFooterMargin(s.footerMarginMm);
        if (s.watermarkEnabled !== undefined) setWatermark(s.watermarkEnabled);
        if (s.regNoAlias) setRegNoAlias(s.regNoAlias);
        if (s.regNoStart !== undefined) setRegNoStart(String(s.regNoStart));
        if (s.useUhid !== undefined) setUseUhid(Boolean(s.useUhid));
        if (s.reportModificationWindow) setReportModificationWindow(s.reportModificationWindow);
        if (s.kycOwnerName) setKycOwnerName(s.kycOwnerName);
        if (s.kycOwnerMobile) setKycOwnerMobile(s.kycOwnerMobile);
        if (s.kycDocsNote) setKycDocsNote(s.kycDocsNote);
        if (s.googleReviewUrl) setGoogleReviewUrl(s.googleReviewUrl);
      }
    }).catch(() => {});
    const onTabSwitch = () => {
      const requested = localStorage.getItem('labsmart_settings_tab') as SettingsTabId | null;
      if (requested) {
        localStorage.removeItem('labsmart_settings_tab');
        setActiveTab(requested);
      }
    };
    window.addEventListener('labsmart-settings-tab', onTabSwitch);
    return () => window.removeEventListener('labsmart-settings-tab', onTabSwitch);
  }, []);

  const handleSubscribe = async () => {
    setIsSubscribing(true);
    setSubscriptionSuccessMsg('');
    try {
      const res = await subscriptionApi.subscribe({
        planTier: selectedPlanTier,
        billingCycle,
        paymentMethod
      });
      if (res.success) {
        setSubscriptionSuccessMsg(res.message || 'Subscription successfully activated!');
        await loadSubscription();
        setTimeout(() => {
          setShowUpgradeModal(false);
          setSubscriptionSuccessMsg('');
        }, 1800);
      }
    } catch (err) {
      console.error('Subscription error:', err);
    } finally {
      setIsSubscribing(false);
    }
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-5)' }}>
        <div>
          <h2 className="h1-title">Laboratory Setup & System Configuration</h2>
          <p className="text-muted" style={{ marginTop: '2px' }}>
            Customize your diagnostic center profile, letterhead margins, SMS gateways, and user access roles.
          </p>
        </div>
      </div>

      {/* 2-Column Split: Vertical Navigation Tabs vs Content Canvas */}
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 'var(--space-5)', alignItems: 'start' }}>
        
        {/* Left Submodule Tabs */}
        <Card style={{ padding: 'var(--space-2)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {[
              { id: 'branch', label: '1. Center Details', icon: <Building size={16} /> },
              { id: 'letterhead', label: '2. Letterhead Designer', icon: <Sliders size={16} /> },
              { id: 'sms', label: '3. SMS & WhatsApp', icon: <MessageSquare size={16} /> },
              { id: 'barcodes', label: '4. Case Reg. No. & Barcodes', icon: <Barcode size={16} /> },
              { id: 'roles', label: '5. Staff Logins & Roles', icon: <Shield size={16} /> },
              { id: 'security', label: '6. Browser Security & IP', icon: <Lock size={16} /> },
              { id: 'plan', label: '7. Cloud Plan & Billings', icon: <CreditCard size={16} /> },
              { id: 'kyc', label: '8. KYC & Documents', icon: <FileCheck size={16} /> },
              { id: 'proofread', label: '9. Proofread Ranges', icon: <ClipboardCheck size={16} /> },
              { id: 'policy', label: '10. Lab Policy', icon: <ShieldAlert size={16} /> },
              { id: 'reviews', label: '11. Build Google Review', icon: <Star size={16} /> },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--space-3)',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: activeTab === tab.id ? 'var(--font-weight-bold)' : 'var(--font-weight-medium)',
                  backgroundColor: activeTab === tab.id ? 'var(--color-primary-light)' : 'transparent',
                  color: activeTab === tab.id ? 'var(--color-primary-link)' : 'var(--text-section)',
                  textAlign: 'left',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </Card>

        {/* Right Configuration Canvas */}
        <div>
          {/* Submodule 1: Branch Details */}
          {activeTab === 'branch' && (
            <Card title="Diagnostic Center & Branch Profile">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <Input
                  label="Official Diagnostic Center Name"
                  required
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input
                    label="Clinical Registration / License No."
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                  />
                  <Input
                    label="Official Reception Phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <Input
                  label="Address Line 1"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input
                    label="Address Line 2"
                    value={addressLine2}
                    onChange={(e) => setAddressLine2(e.target.value)}
                    placeholder="Landmark / Locality"
                  />
                  <Input
                    label="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input
                    label="Postal Code"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                  />
                  <div className="form-group">
                    <label className="form-label">State</label>
                    <select
                      className="select-control"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="form-label" style={{ display: 'block', marginBottom: '8px' }}>Case types</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px', padding: '12px', border: '1px solid var(--border-subtle)', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
                    {CASE_TYPE_OPTIONS.map((ct) => (
                      <label key={ct.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', color: '#334155' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(enabledCaseTypes[ct.id])}
                          onChange={(e) => setEnabledCaseTypes((prev) => ({ ...prev, [ct.id]: e.target.checked }))}
                        />
                        <span>{ct.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <Button
                    variant="primary"
                    icon={<Save size={16} />}
                    onClick={async () => {
                      try {
                        await settingsApi.updateSettings({
                          clinicName: labName,
                          registrationNo: regNo,
                          phone,
                          address,
                          addressLine2,
                          city,
                          postalCode,
                          stateName,
                          enabledCaseTypes: Object.keys(enabledCaseTypes).filter((k) => enabledCaseTypes[k]),
                        });
                        showToast('Center details saved to database!');
                      } catch {
                        showToast('Failed to save center details.');
                      }
                    }}
                  >
                    Save Branch Profile
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 2: Letterhead Designer */}
          {activeTab === 'letterhead' && (
            <Card title="Letterhead Print Margin & Formatting Designer">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <p className="text-muted" style={{ fontSize: 'var(--font-size-sm)' }}>
                  Configure top and bottom margins so your lab reports align with pre-printed doctor stationery.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input
                    label="Header Top Margin (mm)"
                    type="number"
                    value={headerMargin}
                    onChange={(e) => setHeaderMargin(Number(e.target.value))}
                    helperText="Space left blank for pre-printed letterhead logo."
                  />
                  <Input
                    label="Footer Bottom Margin (mm)"
                    type="number"
                    value={footerMargin}
                    onChange={(e) => setFooterMargin(Number(e.target.value))}
                    helperText="Space left blank for signatures and clinic address."
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)' }}>
                    <input
                      type="checkbox"
                      checked={watermark}
                      onChange={(e) => setWatermark(e.target.checked)}
                    />
                    Print faint center security watermark in background of diagnostic report
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)' }}>
                    <input type="checkbox" defaultChecked />
                    Include dynamic authentication QR code on patient report footer
                  </label>
                </div>

                <div>
                  <Button variant="primary" icon={<Save size={16} />}>
                    Save Letterhead Settings
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 3: SMS & WhatsApp */}
          {activeTab === 'sms' && (
            <Card title="SMS & WhatsApp Notification Gateway">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <p className="text-muted" style={{ fontSize: 'var(--font-size-sm)' }}>
                  Configure DLT-approved transactional SMS templates and WhatsApp Cloud API distribution.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input label="Sender ID" defaultValue="LABSMT" />
                  <Input label="DLT Entity Principal ID" defaultValue="1101489102830" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)' }}>
                    <input type="checkbox" defaultChecked /> Send Bill Receipt SMS upon Case Registration
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)' }}>
                    <input type="checkbox" defaultChecked /> Send WhatsApp message with Download Link when Report is Signed Off
                  </label>
                </div>
                <div>
                  <Button variant="primary" icon={<Save size={16} />}>Save Gateway Credentials</Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 4: Case Reg. No. & Barcodes */}
          {activeTab === 'barcodes' && (
            <Card title="Case Reg. No., Sample Tracking & Barcode Label Printer">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input label="Reg. no. alias" value={regNoAlias} onChange={(e) => setRegNoAlias(e.target.value)} placeholder="e.g. BPC" />
                  <Input label="Set reg. no. starting point" type="number" value={regNoStart} onChange={(e) => setRegNoStart(e.target.value)} placeholder="1001" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input label="Barcode Symbology" defaultValue="Code 128" readOnly />
                  <Input label="Label Size" defaultValue="50mm x 25mm (Thermal)" readOnly />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={useUhid} onChange={(e) => setUseUhid(e.target.checked)} /> Use UHID (Unique Health ID)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)', cursor: 'pointer' }}>
                    <input type="checkbox" defaultChecked /> Auto-trigger barcode printing upon bill registration
                  </label>
                </div>
                <div>
                  <Button
                    variant="primary"
                    icon={<Save size={16} />}
                    onClick={async () => {
                      try {
                        await settingsApi.updateSettings({
                          regNoAlias,
                          regNoStart: Number(regNoStart) || 1001,
                          useUhid,
                        });
                        showToast('Case reg. no. & barcode settings saved to database!');
                      } catch {
                        showToast('Failed to save case reg. no. settings.');
                      }
                    }}
                  >
                    Update
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 5: Roles */}
          {activeTab === 'roles' && (
            <Card title="Staff Logins, Access Levels & Permissions">
              <div className="table-container" style={{ border: 'none', boxShadow: 'none' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Staff Role</th>
                      <th>Allowed Capabilities</th>
                      <th style={{ textAlign: 'center' }}>Active Users</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="table-cell-bold">Super Admin / Owner</td>
                      <td>Full unrestricted access to financial ledgers, settings, and rates</td>
                      <td style={{ textAlign: 'center' }}><Badge variant="success">1 User</Badge></td>
                    </tr>
                    <tr>
                      <td className="table-cell-bold">Receptionist / Front Desk</td>
                      <td>Register patients, collect money, search cases (No profit access)</td>
                      <td style={{ textAlign: 'center' }}><Badge variant="neutral">2 Users</Badge></td>
                    </tr>
                    <tr>
                      <td className="table-cell-bold">Consulting Pathologist</td>
                      <td>Verify, edit biological parameters, sign off clinical reports</td>
                      <td style={{ textAlign: 'center' }}><Badge variant="info">1 User</Badge></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Submodule 6: Security */}
          {activeTab === 'security' && (
            <Card title="Browser Security & Authorized Broadband IP Whitelist">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <Input label="Allowed Clinic IP Address" defaultValue="182.74.22.105 (Airtel Broadband)" />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--font-size-sm)' }}>
                    <input type="checkbox" defaultChecked /> Restrict staff logins exclusively to clinic Wi-Fi IP
                  </label>
                </div>
                <div>
                  <Button variant="primary" icon={<Save size={16} />}>Enforce IP Restriction</Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 7: Plan & Billing */}
          {activeTab === 'plan' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              {/* Active Plan Status Header Card */}
              <Card title="Current Subscription Status">
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '16px 20px',
                  backgroundColor: '#f8fafc',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  marginBottom: '16px'
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                      <span className={`badge ${subscriptionData?.isTrial ? 'badge-warning' : 'badge-success'}`}>
                        {subscriptionData?.isTrial ? '14-Day Free Trial Active' : 'Active Paid License'}
                      </span>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        • Multi-Branch Ready • NABL ISO 15189
                      </span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                      {subscriptionData?.planInfo?.name || 'Labsmart Cloud Professional'}
                    </h3>
                    <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                      {subscriptionData?.planInfo?.description || 'Full diagnostic laboratory software suite'}
                    </p>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '12px', color: '#64748b' }}>Remaining License Duration</div>
                    <strong style={{ fontSize: '26px', color: subscriptionData?.daysRemaining <= 5 ? '#e11d48' : '#0284c7', display: 'block' }}>
                      {subscriptionData?.daysRemaining ?? 14} Days
                    </strong>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setSelectedPlanTier('PROFESSIONAL');
                        setShowUpgradeModal(true);
                      }}
                      style={{ marginTop: '6px' }}
                    >
                      <Sparkles size={14} style={{ marginRight: '4px' }} /> Upgrade / Extend Plan
                    </Button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', fontSize: '13px' }}>
                  <div style={{ padding: '10px', background: '#ffffff', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <div style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700 }}>Monthly Bill Quota</div>
                    <div style={{ fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                      {subscriptionData?.subscription?.maxCasesPerMonth > 9999 ? 'Unlimited Bills' : `${subscriptionData?.subscription?.maxCasesPerMonth || 300} Bills/mo`}
                    </div>
                  </div>
                  <div style={{ padding: '10px', background: '#ffffff', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <div style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700 }}>Branch Capacity</div>
                    <div style={{ fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                      {subscriptionData?.subscription?.maxBranches > 99 ? 'Unlimited' : `${subscriptionData?.subscription?.maxBranches || 1} Branches`}
                    </div>
                  </div>
                  <div style={{ padding: '10px', background: '#ffffff', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <div style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700 }}>Period End Date</div>
                    <div style={{ fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                      {subscriptionData?.subscription?.currentPeriodEnd ? new Date(subscriptionData.subscription.currentPeriodEnd).toLocaleDateString() : 'Active'}
                    </div>
                  </div>
                  <div style={{ padding: '10px', background: '#ffffff', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <div style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700 }}>Billing Cycle</div>
                    <div style={{ fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                      {subscriptionData?.subscription?.billingCycle || 'MONTHLY'}
                    </div>
                  </div>
                </div>
              </Card>

              {/* Plans Comparison Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
                {(plansList.length > 0 ? plansList : [
                  {
                    id: 'STARTER',
                    name: 'Labsmart Starter',
                    badge: 'Single Lab',
                    monthlyPrice: 1499,
                    annualPrice: 14990,
                    description: 'Perfect for standalone pathology labs and clinics starting digital operations',
                    maxCasesPerMonth: 300,
                    features: ['Up to 300 Patient Bills / month', 'Pathology Bench Entry & Formats', 'A4 / A5 Standard PDF Reports', 'Email Report Delivery', 'Single Branch']
                  },
                  {
                    id: 'PROFESSIONAL',
                    name: 'Labsmart Professional',
                    badge: 'Most Popular',
                    popular: true,
                    monthlyPrice: 3499,
                    annualPrice: 34990,
                    description: 'Full clinical intelligence & NABL ISO 15189 compliance for high-volume labs',
                    maxCasesPerMonth: 'Unlimited',
                    features: ['Unlimited Patient Bills', 'Automated Formula Engine', '90-Day Delta Check shift warnings', 'NABL ISO 15189 Compliance', 'WhatsApp & SMS Delivery', 'Specimen Tube Barcode Labels', 'QR Code Report Verification']
                  },
                  {
                    id: 'ENTERPRISE',
                    name: 'Labsmart Enterprise Network',
                    badge: 'Multi-Modality & Hospital',
                    monthlyPrice: 6999,
                    annualPrice: 69990,
                    description: 'Complete diagnostic network suite covering Pathology, Ultrasound, and Digital X-Ray',
                    maxCasesPerMonth: 'Unlimited',
                    features: ['All Capabilities of Professional', 'Ultrasound (USG) & PC-PNDT Forms', 'Digital X-Ray & AERB Logs', 'Multi-Branch Live Sync', 'Terminal Hardware Lockdown', '24/7 Priority Support']
                  }
                ]).map((plan) => (
                  <Card
                    key={plan.id}
                    style={{
                      border: plan.popular ? '2px solid #0284c7' : '1px solid #e2e8f0',
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    {plan.popular && (
                      <div style={{
                        position: 'absolute',
                        top: '-10px',
                        right: '16px',
                        background: '#0284c7',
                        color: '#ffffff',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '12px'
                      }}>
                        RECOMMENDED
                      </div>
                    )}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h4 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>{plan.name}</h4>
                        <span style={{ fontSize: '11px', padding: '2px 6px', background: '#f1f5f9', borderRadius: '4px', fontWeight: 600 }}>{plan.badge}</span>
                      </div>
                      <p style={{ fontSize: '12px', color: '#64748b', marginTop: '6px', minHeight: '36px' }}>{plan.description}</p>
                      
                      <div style={{ margin: '14px 0', padding: '12px 0', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                          <span style={{ fontSize: '24px', fontWeight: 800, color: '#0f172a' }}>₹{plan.monthlyPrice.toLocaleString()}</span>
                          <span style={{ fontSize: '12px', color: '#64748b' }}>/ month</span>
                        </div>
                        <div style={{ fontSize: '11px', color: '#059669', fontWeight: 600, marginTop: '2px' }}>
                          or ₹{plan.annualPrice.toLocaleString()} billed annually (Save 17%)
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
                        {plan.features.map((feat: string, idx: number) => (
                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#334155' }}>
                            <Check size={14} color="#059669" style={{ flexShrink: 0 }} />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <Button
                      variant={plan.popular ? 'primary' : 'secondary'}
                      onClick={() => {
                        setSelectedPlanTier(plan.id);
                        setShowUpgradeModal(true);
                      }}
                      style={{ width: '100%' }}
                    >
                      {subscriptionData?.subscription?.planTier === plan.id ? 'Current Plan (Extend)' : `Choose ${plan.name.split(' ')[1]}`}
                    </Button>
                  </Card>
                ))}
              </div>

              {/* Upgrade / Subscription Modal Dialog */}
              {showUpgradeModal && (
                <div style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.75)',
                  backdropFilter: 'blur(6px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '20px',
                  zIndex: 1000
                }}>
                  <div style={{
                    width: '100%',
                    maxWidth: '520px',
                    background: '#ffffff',
                    borderRadius: '16px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
                    overflow: 'hidden'
                  }}>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '18px 24px',
                      borderBottom: '1px solid #f1f5f9',
                      background: '#f8fafc'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a', fontWeight: 700, fontSize: '16px' }}>
                        <Sparkles size={20} color="#0284c7" />
                        <span>Confirm Plan & Payment</span>
                      </div>
                      <button
                        onClick={() => setShowUpgradeModal(false)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '4px' }}
                      >
                        <X size={20} />
                      </button>
                    </div>

                    <div style={{ padding: '24px' }}>
                      {subscriptionSuccessMsg && (
                        <div style={{ padding: '12px', borderRadius: '8px', background: '#ecfdf5', color: '#047857', fontSize: '13px', fontWeight: 600, marginBottom: '16px' }}>
                          ✓ {subscriptionSuccessMsg}
                        </div>
                      )}

                      {/* Billing Cycle Toggle */}
                      <div style={{ marginBottom: '18px' }}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                          Select Billing Term
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => setBillingCycle('MONTHLY')}
                            style={{
                              padding: '10px',
                              borderRadius: '8px',
                              border: billingCycle === 'MONTHLY' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                              background: billingCycle === 'MONTHLY' ? '#f0f9ff' : '#ffffff',
                              fontWeight: 700,
                              fontSize: '13px',
                              cursor: 'pointer',
                              color: billingCycle === 'MONTHLY' ? '#0369a1' : '#475569'
                            }}
                          >
                            Monthly Cycle
                          </button>
                          <button
                            type="button"
                            onClick={() => setBillingCycle('ANNUAL')}
                            style={{
                              padding: '10px',
                              borderRadius: '8px',
                              border: billingCycle === 'ANNUAL' ? '2px solid #059669' : '1px solid #cbd5e1',
                              background: billingCycle === 'ANNUAL' ? '#ecfdf5' : '#ffffff',
                              fontWeight: 700,
                              fontSize: '13px',
                              cursor: 'pointer',
                              color: billingCycle === 'ANNUAL' ? '#047857' : '#475569'
                            }}
                          >
                            Annual (Save 17% + 2 Mo Free)
                          </button>
                        </div>
                      </div>

                      {/* Payment Method Selector */}
                      <div style={{ marginBottom: '20px' }}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                          Payment Instrument
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                          {[
                            { id: 'DIRECT_UPI', label: 'UPI / QR', icon: <QrCode size={16} /> },
                            { id: 'CARD', label: 'Credit Card', icon: <CreditCard size={16} /> },
                            { id: 'NETBANKING', label: 'Net Banking', icon: <Building size={16} /> }
                          ].map(pm => (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => setPaymentMethod(pm.id)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                padding: '10px',
                                borderRadius: '8px',
                                border: paymentMethod === pm.id ? '2px solid #0284c7' : '1px solid #cbd5e1',
                                background: paymentMethod === pm.id ? '#f0f9ff' : '#ffffff',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                color: paymentMethod === pm.id ? '#0369a1' : '#475569'
                              }}
                            >
                              {pm.icon}
                              <span>{pm.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Summary Banner */}
                      <div style={{ padding: '14px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '22px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                          <span style={{ color: '#64748b' }}>Selected Tier:</span>
                          <strong style={{ color: '#0f172a' }}>{selectedPlanTier}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                          <span style={{ color: '#64748b' }}>Validity Term:</span>
                          <strong style={{ color: '#0f172a' }}>{billingCycle === 'ANNUAL' ? '365 Days (1 Year)' : '30 Days'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
                          <span style={{ fontWeight: 700, color: '#0f172a' }}>Total Amount Payable:</span>
                          <strong style={{ color: '#059669', fontSize: '18px' }}>
                            {selectedPlanTier === 'STARTER' ? (billingCycle === 'ANNUAL' ? '₹14,990' : '₹1,499') :
                             selectedPlanTier === 'ENTERPRISE' ? (billingCycle === 'ANNUAL' ? '₹69,990' : '₹6,999') :
                             (billingCycle === 'ANNUAL' ? '₹34,990' : '₹3,499')}
                          </strong>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                        <Button variant="secondary" onClick={() => setShowUpgradeModal(false)}>
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          onClick={handleSubscribe}
                          disabled={isSubscribing}
                        >
                          {isSubscribing ? 'Activating License...' : 'Authorize & Activate License'}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Submodule 8: KYC & Documents */}
          {activeTab === 'kyc' && (
            <Card title="KYC & Laboratory Verification">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <Input label="Lab owner name" value={kycOwnerName} onChange={(e) => setKycOwnerName(e.target.value)} placeholder="Owner full name" />
                  <Input label="Lab owner mobile (+91)" value={kycOwnerMobile} onChange={(e) => setKycOwnerMobile(e.target.value)} placeholder="10-digit mobile" />
                </div>
                <Input label="Lab name" value={labName} onChange={(e) => setLabName(e.target.value)} />
                <Input label="Lab address" value={address} onChange={(e) => setAddress(e.target.value)} />
                <Input label="Allowed Documents / License Reference" value={kycDocsNote} onChange={(e) => setKycDocsNote(e.target.value)} placeholder="Registration certificate, Aadhaar, Clinical Establishment License" />
                <div>
                  <Button
                    variant="primary"
                    icon={<Save size={16} />}
                    onClick={async () => {
                      try {
                        await settingsApi.updateSettings({
                          clinicName: labName,
                          address,
                          kycOwnerName,
                          kycOwnerMobile,
                          kycDocsNote,
                        });
                        showToast('KYC details saved to database!');
                      } catch {
                        showToast('Failed to save KYC details.');
                      }
                    }}
                  >
                    Update KYC
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 9: Proofread Normal Ranges */}
          {activeTab === 'proofread' && (
            <Card title="Proofread Normal Values & Reference Ranges">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {['Haematology', 'Biochemistry', 'Serology & Immunology', 'Clinical Pathology', 'Endocrinology', 'Microbiology'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setProofreadCategory(cat)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: '16px',
                        fontSize: '12px',
                        fontWeight: 600,
                        border: proofreadCategory === cat ? '1px solid #0284c7' : '1px solid #cbd5e1',
                        backgroundColor: proofreadCategory === cat ? '#0284c7' : '#ffffff',
                        color: proofreadCategory === cat ? '#ffffff' : '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <Input
                  placeholder="Search test name in category..."
                  value={proofreadSearch}
                  onChange={(e) => setProofreadSearch(e.target.value)}
                />
                <div className="table-container" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Test</th>
                        <th>Unit</th>
                        <th>Reference Range</th>
                        <th style={{ textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ALL_LABSMART_TESTS.filter(
                        (t) =>
                          t.category === proofreadCategory &&
                          (!proofreadSearch.trim() || t.name.toLowerCase().includes(proofreadSearch.toLowerCase()))
                      ).map((t) => (
                        <tr key={t.id}>
                          <td className="table-cell-bold">{t.name}</td>
                          <td>{t.unit || '—'}</td>
                          <td style={{ fontSize: '12px', color: '#475569' }}>
                            {t.normalValues?.ranges?.[0]?.displayRange ||
                              t.normalValues?.textualNormal ||
                              (t.parameters && t.parameters.length > 0 ? `${t.parameters.length} parameters` : '—')}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => {
                                localStorage.setItem('labsmart_active_test_id', t.id);
                                window.history.pushState({}, '', `/37749971/lab_tests/${t.id}`);
                                window.dispatchEvent(new PopStateEvent('popstate'));
                              }}
                              style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 600, cursor: 'pointer', fontSize: '12px' }}
                            >
                              Edit normal values
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 10: Lab Policy */}
          {activeTab === 'policy' && (
            <Card title="Lab Policy">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', maxWidth: '460px' }}>
                <div className="form-group">
                  <label className="form-label">Allow modification of lab reports upto</label>
                  <select
                    className="select-control"
                    value={reportModificationWindow}
                    onChange={(e) => setReportModificationWindow(e.target.value)}
                  >
                    <option value="3 days">3 days</option>
                    <option value="1 week">1 week</option>
                    <option value="15 days">15 days</option>
                    <option value="1 month">1 month</option>
                    <option value="3 months">3 months</option>
                    <option value="1 year">1 year</option>
                    <option value="3 years">3 years</option>
                    <option value="5 years">5 years</option>
                  </select>
                  <p className="text-muted" style={{ fontSize: '12px', marginTop: '6px' }}>
                    Hard limit: 5 years. Reports older than the selected window cannot be modified.
                  </p>
                </div>
                <div>
                  <Button
                    variant="primary"
                    icon={<Save size={16} />}
                    onClick={async () => {
                      try {
                        await settingsApi.updateSettings({ reportModificationWindow });
                        showToast(`Lab policy saved (${reportModificationWindow})`);
                      } catch {
                        showToast('Failed to save lab policy.');
                      }
                    }}
                  >
                    Update
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Submodule 11: Build Google Review */}
          {activeTab === 'reviews' && (
            <Card title="Build Google Review">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', maxWidth: '520px' }}>
                <p className="text-muted" style={{ fontSize: '13px', margin: 0 }}>
                  Automatically invite satisfied patients to leave a Google review via SMS & WhatsApp when reports are ready.
                </p>
                <Input
                  label="Google Business Review Link"
                  value={googleReviewUrl}
                  onChange={(e) => setGoogleReviewUrl(e.target.value)}
                  placeholder="https://g.page/r/..."
                />
                <div>
                  <Button
                    variant="primary"
                    icon={<Save size={16} />}
                    onClick={async () => {
                      try {
                        await settingsApi.updateSettings({ googleReviewUrl });
                        showToast('Google review link saved to database!');
                      } catch {
                        showToast('Failed to save Google review link.');
                      }
                    }}
                  >
                    Save Review Link
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {toastMsg && (
        <div style={{ position: 'fixed', bottom: '24px', right: '24px', backgroundColor: '#0f172a', color: '#ffffff', padding: '12px 20px', borderRadius: '8px', zIndex: 9999, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 500, boxShadow: '0 10px 15px -3px rgba(0,0,0,0.2)' }}>
          <Check size={16} color="#22c55e" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};
