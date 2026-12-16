import React, { useEffect, useState } from 'react';
import { Save, Info } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';
import { Input } from '../atoms/Input';

interface CaseRegNoFormProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const CaseRegNoForm: React.FC<CaseRegNoFormProps> = ({ settings, onSaved, onNotify }) => {
  const [regNoAlias, setRegNoAlias] = useState('BPC');
  const [regNoStart, setRegNoStart] = useState<number>(1001);
  const [useUhid, setUseUhid] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setRegNoAlias(settings.regNoAlias || 'BPC');
    setRegNoStart(settings.regNoStart ?? 1001);
    setUseUhid(settings.useUhid !== false);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsApi.updateSettings({
        regNoAlias: regNoAlias.trim(),
        regNoStart: Math.max(1, Math.min(2000000000, Number(regNoStart) || 1001)),
        useUhid,
      });
      if (res?.success) {
        onSaved(res.data);
        onNotify('Case registration number settings saved.');
      } else {
        onNotify('Failed to save case registration settings.');
      }
    } catch {
      onNotify('Failed to save case registration settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '480px' }}>
      <Input
        label="Reg. no. alias"
        value={regNoAlias}
        onChange={(e) => setRegNoAlias(e.target.value)}
        placeholder="e.g. BPC"
      />
      <div>
        <Input
          label="Set reg. no. starting point"
          type="number"
          min={1}
          max={2000000000}
          value={regNoStart}
          onChange={(e) => setRegNoStart(Number(e.target.value))}
        />
        <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
          Current reg. no. starting point is set to <strong>{regNoStart || 1001}</strong>
        </p>
      </div>
      <div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={useUhid}
            onChange={(e) => setUseUhid(e.target.checked)}
            style={{ width: '15px', height: '15px', cursor: 'pointer' }}
          />
          <span>Use UHID</span>
          <span
            title="UHID (Unique Health Identification) lets you assign manual ID to each patient. Mostly useful for Hospitals."
            style={{ display: 'inline-flex', alignItems: 'center', color: '#64748b' }}
          >
            <Info size={14} />
          </span>
        </label>
        <p style={{ margin: '4px 0 0 23px', fontSize: '12px', color: '#64748b' }}>
          UHID (Unique Health Identification) lets you assign manual ID to each patient. Mostly useful for Hospitals.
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
