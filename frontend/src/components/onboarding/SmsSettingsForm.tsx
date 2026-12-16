import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Info, Save } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';
import { Input } from '../atoms/Input';

interface SmsSettingsFormProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const SmsSettingsForm: React.FC<SmsSettingsFormProps> = ({ settings, onSaved, onNotify }) => {
  const [senderId, setSenderId] = useState('LABSMT');
  const [dltPrincipalId, setDltPrincipalId] = useState('');
  const [sendWelcomeSms, setSendWelcomeSms] = useState(true);
  const [sendBillSms, setSendBillSms] = useState(true);
  const [sendReportReadySms, setSendReportReadySms] = useState(true);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setSenderId(settings.smsSenderId || 'LABSMT');
    setDltPrincipalId(settings.dltPrincipalId || '');
    try {
      const parsed = settings.smsSettings ? JSON.parse(settings.smsSettings) : {};
      setSendWelcomeSms(parsed.sendWelcomeSms !== false);
      setSendBillSms(parsed.sendBillSms !== false);
      setSendReportReadySms(parsed.sendReportReadySms !== false);
    } catch {}
  }, [settings]);

  const clinicName = settings?.clinicName || 'Aastha Polyclinic';
  const clinicPhone = settings?.phone || '+91 9876543210';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsApi.updateSettings({
        smsSenderId: senderId.trim() || 'LABSMT',
        dltPrincipalId: dltPrincipalId.trim(),
        smsSettings: JSON.stringify({ sendWelcomeSms, sendBillSms, sendReportReadySms }),
      });
      if (res?.success) {
        onSaved(res.data);
        onNotify('SMS settings updated.');
      } else {
        onNotify('Failed to update SMS settings.');
      }
    } catch {
      onNotify('Failed to update SMS settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '680px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '10px 14px', borderRadius: '6px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', fontSize: '13px', color: '#0369a1' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Info size={15} />
          <span>SMS is charged at 20p per credit. Buy credits from SMS credits page.</span>
        </div>
        <button
          type="button"
          onClick={() => setShowHowItWorks((v) => !v)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: '#1d4ed8', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
        >
          <span>How it works?</span>
          {showHowItWorks ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {showHowItWorks && (
        <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '12px', color: '#475569', lineHeight: 1.6 }}>
          Automated transactional SMS messages use pre-approved DLT/TRAI templates so they deliver even to DND numbers. Messages include your registered clinic name and phone number.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
        <Input label="DLT Sender ID (Header)" value={senderId} onChange={(e) => setSenderId(e.target.value)} />
        <Input label="DLT Principal / Entity ID" value={dltPrincipalId} onChange={(e) => setDltPrincipalId(e.target.value)} />
      </div>

      {/* 3 SMS Toggles + Live Previews */}
      {[
        {
          label: 'Send welcome sms',
          checked: sendWelcomeSms,
          onChange: setSendWelcomeSms,
          preview: `HP-${senderId}: Welcome to ${clinicName}. For queries call ${clinicPhone}.`,
        },
        {
          label: 'Send bill sms',
          checked: sendBillSms,
          onChange: setSendBillSms,
          preview: `HP-${senderId}: Bill #REG_NO generated. Paid: Rs.FEE_PAID, Total: Rs.TOTAL_FEE, Balance: Rs.BALANCE. - ${clinicName}`,
        },
        {
          label: 'Send report ready sms',
          checked: sendReportReadySms,
          onChange: setSendReportReadySms,
          preview: `HP-${senderId}: Your lab report for #REG_NO is ready at ${clinicName}. Call ${clinicPhone} for assistance.`,
        },
      ].map((item) => (
        <div key={item.label} style={{ padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: '#0f172a', cursor: 'pointer', marginBottom: '8px' }}>
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => item.onChange(e.target.checked)}
              style={{ width: '15px', height: '15px', cursor: 'pointer' }}
            />
            <span>{item.label}</span>
          </label>
          <div style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '12px', color: '#475569', fontFamily: 'monospace' }}>
            {item.preview}
          </div>
        </div>
      ))}

      <div>
        <Button type="submit" variant="primary" icon={<Save size={16} />} disabled={saving}>
          {saving ? 'Updating...' : 'Update'}
        </Button>
      </div>
    </form>
  );
};
