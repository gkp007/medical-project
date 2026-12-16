import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';

interface LabPolicyFormProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const LabPolicyForm: React.FC<LabPolicyFormProps> = ({ settings, onSaved, onNotify }) => {
  const [windowVal, setWindowVal] = useState('1 month');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings?.reportModificationWindow) {
      setWindowVal(settings.reportModificationWindow);
    }
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsApi.updateSettings({ reportModificationWindow: windowVal });
      if (res?.success) {
        onSaved(res.data);
        onNotify(`Lab policy saved (${windowVal}).`);
      } else {
        onNotify('Failed to save lab policy.');
      }
    } catch {
      onNotify('Failed to save lab policy.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '480px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>Lab policy</span>
        <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#e0f2fe', color: '#0369a1', fontSize: '10px', fontWeight: 800 }}>
          BETA
        </span>
      </div>

      <div className="form-group">
        <label className="form-label">Allow modification of lab reports upto</label>
        <select
          className="select-control"
          value={windowVal}
          onChange={(e) => setWindowVal(e.target.value)}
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
        <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#64748b' }}>
          Limitation by software: Reports older than 5 years cannot be updated.
        </p>
      </div>

      <div>
        <Button type="submit" variant="primary" icon={<Save size={16} />} disabled={saving}>
          {saving ? 'Updating...' : 'Update'}
        </Button>
      </div>
    </form>
  );
};
