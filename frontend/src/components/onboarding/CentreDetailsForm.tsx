import React, { useEffect, useState } from 'react';
import { Info, Save } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';
import { Input } from '../atoms/Input';

const CASE_TYPE_OPTIONS = [
  { key: 'LabCase', label: 'Lab case' },
  { key: 'UsgCase', label: 'Usg case' },
  { key: 'DigitalXrayCase', label: 'Digital xray case' },
  { key: 'XrayCase', label: 'Xray case' },
  { key: 'OutsourceLabCase', label: 'Outsource lab case' },
  { key: 'EcgCase', label: 'Ecg case' },
  { key: 'CtScanCase', label: 'Ct scan case' },
  { key: 'MriCase', label: 'Mri case' },
  { key: 'EpsCase', label: 'Eps case' },
  { key: 'OpgCase', label: 'Opg case' },
  { key: 'CardiologyCase', label: 'Cardiology case' },
  { key: 'EegCase', label: 'Eeg case' },
  { key: 'MammographyCase', label: 'Mammography case' },
];

const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan',
  'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

interface CentreDetailsFormProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const CentreDetailsForm: React.FC<CentreDetailsFormProps> = ({ settings, onSaved, onNotify }) => {
  const [name, setName] = useState('');
  const [caseTypes, setCaseTypes] = useState<string[]>(['LabCase', 'OutsourceLabCase']);
  const [phone, setPhone] = useState('');
  const [address1, setAddress1] = useState('');
  const [address2, setAddress2] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [stateName, setStateName] = useState('Odisha');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setName(settings.clinicName || '');
    setPhone(settings.phone || '');
    setAddress1(settings.address || '');
    setAddress2(settings.addressLine2 || '');
    setCity(settings.city || '');
    setPostalCode(settings.postalCode || '');
    setStateName(settings.stateName || 'Odisha');
    try {
      const parsed = settings.enabledCaseTypes ? JSON.parse(settings.enabledCaseTypes) : ['LabCase', 'OutsourceLabCase'];
      setCaseTypes(Array.isArray(parsed) && parsed.length ? parsed : ['LabCase', 'OutsourceLabCase']);
    } catch {
      setCaseTypes(['LabCase', 'OutsourceLabCase']);
    }
  }, [settings]);

  const toggleCaseType = (key: string) => {
    setCaseTypes((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsApi.updateSettings({
        phone: phone.trim(),
        address: address1.trim(),
        addressLine2: address2.trim(),
        city: city.trim(),
        postalCode: postalCode.trim(),
        stateName,
        enabledCaseTypes: JSON.stringify(caseTypes),
      });
      if (res?.success) {
        onSaved(res.data);
        onNotify('Centre details updated.');
      } else {
        onNotify('Failed to update centre details.');
      }
    } catch {
      onNotify('Failed to update centre details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '720px' }}>
      <Input
        label="Name (contact support to update)"
        required
        disabled
        value={name}
        onChange={() => {}}
      />

      <div>
        <label className="form-label" style={{ marginBottom: '8px', display: 'block' }}>
          Case types
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px', padding: '12px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          {CASE_TYPE_OPTIONS.map((ct) => (
            <label key={ct.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#1e293b', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={caseTypes.includes(ct.key)}
                onChange={() => toggleCaseType(ct.key)}
                style={{ width: '14px', height: '14px', cursor: 'pointer' }}
              />
              <span>{ct.label}</span>
            </label>
          ))}
        </div>
      </div>

      <Input
        label="Centre phone number"
        type="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="Phone number used in welcome SMS"
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
        <Input label="Address line one" value={address1} onChange={(e) => setAddress1(e.target.value)} />
        <Input label="Address line two" value={address2} onChange={(e) => setAddress2(e.target.value)} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px' }}>
        <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
        <Input label="Postal code" type="number" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
        <div className="form-group">
          <label className="form-label">State</label>
          <select className="select-control" value={stateName} onChange={(e) => setStateName(e.target.value)}>
            {INDIAN_STATES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', fontSize: '12px', color: '#0369a1', lineHeight: 1.7 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, marginBottom: '4px' }}>
          <Info size={14} />
          <span>Note:</span>
        </div>
        <div>Centre details will be used to print the bills.</div>
        <div>Centre phone number will be used in the welcome sms.</div>
        <div><strong>Country:</strong> India &nbsp;|&nbsp; <strong>Currency symbol:</strong> Rs. &nbsp;|&nbsp; <strong>Timezone:</strong> New Delhi</div>
      </div>

      <div>
        <Button type="submit" variant="primary" icon={<Save size={16} />} disabled={saving}>
          {saving ? 'Updating...' : 'Update'}
        </Button>
      </div>
    </form>
  );
};
