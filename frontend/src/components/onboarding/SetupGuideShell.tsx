import React, { useEffect, useState } from 'react';
import {
  Building2, CheckCircle2, ChevronLeft, ChevronRight, FileCheck,
  FileSpreadsheet, FileText, Hash, Layers, MessageSquare, ShieldCheck,
  SkipForward, Star, TestTube2,
} from 'lucide-react';
import { settingsApi } from '../../services/api';
import { KycForm } from './KycForm';
import { CentreDetailsForm } from './CentreDetailsForm';
import { LetterheadDesigner } from './LetterheadDesigner';
import { GoogleReviewPanel } from './GoogleReviewPanel';
import { SmsSettingsForm } from './SmsSettingsForm';
import { CaseRegNoForm } from './CaseRegNoForm';
import { ProofreadModule } from './ProofreadModule';
import { LabPolicyForm } from './LabPolicyForm';
import { RatelistPage } from '../../pages/manage/RatelistPage';
import { TestPanelsPage } from '../../pages/manage/TestPanelsPage';

export type OnboardingStepId =
  | 'kyc'
  | 'centre_details'
  | 'ratelist'
  | 'letterhead'
  | 'build_google_review'
  | 'sms_setting'
  | 'sample_tracking'
  | 'panels'
  | 'proofread'
  | 'lab_policy';

const STEPS: Array<{ id: OnboardingStepId; label: string; icon: React.ReactNode }> = [
  { id: 'kyc', label: 'KYC', icon: <ShieldCheck size={16} /> },
  { id: 'centre_details', label: 'Center details', icon: <Building2 size={16} /> },
  { id: 'ratelist', label: 'Ratelist', icon: <FileSpreadsheet size={16} /> },
  { id: 'letterhead', label: 'Letterhead', icon: <FileText size={16} /> },
  { id: 'build_google_review', label: 'Google review', icon: <Star size={16} /> },
  { id: 'sms_setting', label: 'SMS', icon: <MessageSquare size={16} /> },
  { id: 'sample_tracking', label: 'Case reg. no.', icon: <Hash size={16} /> },
  { id: 'panels', label: 'Panels', icon: <Layers size={16} /> },
  { id: 'proofread', label: 'Proofread', icon: <TestTube2 size={16} /> },
  { id: 'lab_policy', label: 'Lab policy', icon: <FileCheck size={16} /> },
];

interface SetupGuideShellProps {
  initialStep?: OnboardingStepId;
  onExitOnboarding: () => void;
  onNavigate?: (screen: string) => void;
}

export const SetupGuideShell: React.FC<SetupGuideShellProps> = ({
  initialStep = 'kyc',
  onExitOnboarding,
  onNavigate,
}) => {
  const [activeStep, setActiveStep] = useState<OnboardingStepId>(initialStep);
  const [settings, setSettings] = useState<any>(null);
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    setActiveStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    settingsApi.getSettings().then((res) => {
      if (res?.success && res.data) {
        setSettings(res.data);
        try {
          const st = res.data.onboardingState ? JSON.parse(res.data.onboardingState) : {};
          if (Array.isArray(st.completedSteps)) setCompletedSteps(st.completedSteps);
        } catch {}
      }
    }).catch(() => {});
  }, []);

  const persistOnboardingProgress = async (nextCompleted: string[], extra?: { skipped?: boolean; finished?: boolean }) => {
    setCompletedSteps(nextCompleted);
    try {
      await settingsApi.updateSettings({
        onboardingState: JSON.stringify({
          completedSteps: nextCompleted,
          skipped: Boolean(extra?.skipped),
          finished: Boolean(extra?.finished),
        }),
      });
    } catch {}
  };

  const handleStepSaved = async (updatedSettings: any) => {
    setSettings(updatedSettings);
    if (!completedSteps.includes(activeStep)) {
      await persistOnboardingProgress([...completedSteps, activeStep]);
    }
  };

  const currentIdx = STEPS.findIndex((s) => s.id === activeStep);
  const prevStep = currentIdx > 0 ? STEPS[currentIdx - 1] : null;
  const nextStep = currentIdx < STEPS.length - 1 ? STEPS[currentIdx + 1] : null;

  const goStep = (stepId: OnboardingStepId) => {
    setActiveStep(stepId);
    const pathMap: Record<OnboardingStepId, string> = {
      kyc: '/onboarding/kyc',
      centre_details: '/onboarding/centre_details',
      ratelist: '/onboarding/ratelist',
      letterhead: '/onboarding/letterhead',
      build_google_review: '/onboarding/build_google_review',
      sms_setting: '/onboarding/sms_setting',
      sample_tracking: '/onboarding/sample_tracking',
      panels: '/onboarding/panels',
      proofread: '/onboarding/proofread',
      lab_policy: '/onboarding/lab_policy',
    };
    window.history.pushState({}, '', pathMap[stepId]);
  };

  return (
    <div style={{ display: 'flex', minHeight: 'calc(100vh - 64px)', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
      {toast && (
        <div style={{ position: 'fixed', top: '80px', right: '24px', backgroundColor: '#0f172a', color: '#ffffff', padding: '10px 18px', borderRadius: '8px', boxShadow: '0 10px 15px rgba(0,0,0,0.2)', zIndex: 90, fontSize: '13px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={16} color="#22c55e" />
          <span>{toast}</span>
        </div>
      )}

      {/* Dark Left Setup Guide Sidebar */}
      <aside style={{ width: '230px', flexShrink: 0, backgroundColor: '#132238', color: '#e2e8f0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div>
          <div style={{ padding: '20px 18px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#ffffff' }}>Setup Guide</h2>
          </div>
          <nav style={{ display: 'flex', flexDirection: 'column', padding: '8px 0' }}>
            {STEPS.map((step) => {
              const isActive = step.id === activeStep;
              const isDone = completedSteps.includes(step.id);
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => goStep(step.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '11px 16px',
                    border: 'none',
                    borderLeft: isActive ? '3px solid #60a5fa' : '3px solid transparent',
                    backgroundColor: isActive ? '#1e3a5f' : 'transparent',
                    color: isActive ? '#ffffff' : '#cbd5e1',
                    fontSize: '13px',
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                    {step.icon}
                    <span>{step.label}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    {isDone && <CheckCircle2 size={13} color="#4ade80" />}
                    <ChevronRight size={14} opacity={0.65} />
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div style={{ padding: '14px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
          <button
            type="button"
            onClick={async () => {
              await persistOnboardingProgress(completedSteps, { skipped: true });
              onExitOnboarding();
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid rgba(255,255,255,0.25)',
              backgroundColor: 'transparent',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>Skip setup</span>
            <SkipForward size={14} />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Step Header + Prev/Next */}
        <div style={{ padding: '18px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 700, color: '#0f172a' }}>
            {STEPS[currentIdx]?.label}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {prevStep && (
              <button
                type="button"
                onClick={() => goStep(prevStep.id)}
                className="btn btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '13px', padding: '6px 12px' }}
              >
                <ChevronLeft size={14} />
                <span>Prev</span>
              </button>
            )}
            {nextStep ? (
              <button
                type="button"
                onClick={() => goStep(nextStep.id)}
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '13px', padding: '6px 14px' }}
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await persistOnboardingProgress([...new Set([...completedSteps, 'lab_policy'])], { finished: true });
                  onExitOnboarding();
                }}
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '13px', padding: '6px 14px' }}
              >
                <span>Finish</span>
                <CheckCircle2 size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Active Step Body */}
        <div style={{ padding: '24px', flex: 1, overflowY: 'auto' }}>
          {activeStep === 'kyc' && <KycForm settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
          {activeStep === 'centre_details' && <CentreDetailsForm settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
          {activeStep === 'ratelist' && <RatelistPage onNavigate={onNavigate} />}
          {activeStep === 'letterhead' && <LetterheadDesigner settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
          {activeStep === 'build_google_review' && <GoogleReviewPanel settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
          {activeStep === 'sms_setting' && <SmsSettingsForm settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
          {activeStep === 'sample_tracking' && <CaseRegNoForm settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
          {activeStep === 'panels' && <TestPanelsPage />}
          {activeStep === 'proofread' && <ProofreadModule onNotify={notify} />}
          {activeStep === 'lab_policy' && <LabPolicyForm settings={settings} onSaved={handleStepSaved} onNotify={notify} />}
        </div>
      </div>
    </div>
  );
};
