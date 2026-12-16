import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Save, Trash2, Upload } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';
import { Input } from '../atoms/Input';

interface KycDoc {
  id: string;
  fileName: string;
  dataUrl?: string;
  uploadedAt: string;
}

interface KycFormProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const KycForm: React.FC<KycFormProps> = ({ settings, onSaved, onNotify }) => {
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');
  const [labName, setLabName] = useState('');
  const [labAddress, setLabAddress] = useState('');
  const [docs, setDocs] = useState<KycDoc[]>([]);
  const [showAllowedDocs, setShowAllowedDocs] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setOwnerName(settings.kycOwnerName || '');
    setOwnerMobile(settings.kycOwnerMobile || '');
    setLabName(settings.clinicName || '');
    setLabAddress(settings.address || '');
    try {
      const parsed = settings.kycDocuments ? JSON.parse(settings.kycDocuments) : [];
      setDocs(Array.isArray(parsed) ? parsed : []);
    } catch {
      setDocs([]);
    }
  }, [settings]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    files.forEach((file) => {
      if (file.size > 2 * 1024 * 1024) {
        onNotify(`${file.name} exceeds 2MB limit.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const nextDoc: KycDoc = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
          uploadedAt: new Date().toISOString(),
        };
        setDocs((prev) => [...prev, nextDoc]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerName.trim() || !ownerMobile.trim() || !labName.trim() || !labAddress.trim()) {
      onNotify('Please fill all required KYC fields.');
      return;
    }
    setSaving(true);
    try {
      const res = await settingsApi.updateSettings({
        kycOwnerName: ownerName.trim(),
        kycOwnerMobile: ownerMobile.trim(),
        clinicName: labName.trim(),
        address: labAddress.trim(),
        kycDocuments: JSON.stringify(docs),
      });
      if (res?.success) {
        onSaved(res.data);
        onNotify('KYC details saved.');
      } else {
        onNotify('Failed to save KYC details.');
      }
    } catch {
      onNotify('Failed to save KYC details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '640px' }}>
      <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>Ownership verification details</p>

      <Input
        label="Lab owner name"
        required
        value={ownerName}
        onChange={(e) => setOwnerName(e.target.value)}
        placeholder="Owner full name"
      />

      <div className="form-group">
        <label className="form-label">
          Lab owner mobile number <span className="required">*</span>
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ padding: '8px 12px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', fontWeight: 600, color: '#475569' }}>
            +91
          </span>
          <input
            type="tel"
            maxLength={10}
            className="input-control"
            value={ownerMobile}
            onChange={(e) => setOwnerMobile(e.target.value.replace(/\D/g, ''))}
            placeholder="10-digit mobile number"
            style={{ flex: 1 }}
          />
        </div>
      </div>

      <Input
        label="Lab name"
        required
        value={labName}
        onChange={(e) => setLabName(e.target.value)}
        placeholder="Registered laboratory name"
      />

      <div className="form-group">
        <label className="form-label">
          Lab address <span className="required">*</span>
        </label>
        <textarea
          rows={3}
          className="input-control"
          value={labAddress}
          onChange={(e) => setLabAddress(e.target.value)}
          placeholder="Complete laboratory address"
          style={{ resize: 'vertical' }}
        />
      </div>

      {/* Document Upload & Allowed Documents Toggle */}
      <div style={{ padding: '14px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>
            Verification Documents
          </span>
          <button
            type="button"
            onClick={() => setShowAllowedDocs((v) => !v)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: '#2563eb', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >
            <span>Allowed Documents</span>
            {showAllowedDocs ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {showAllowedDocs && (
          <ul style={{ margin: '0 0 12px 18px', padding: 0, fontSize: '12px', color: '#475569', lineHeight: 1.7 }}>
            <li>Lab license</li>
            <li>Rent agreement with lab name and owner name</li>
            <li>Bio medical waste, pollution document with owner name</li>
          </ul>
        )}

        {docs.length === 0 ? (
          <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '10px' }}>
            No documents uploaded yet.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
            {docs.map((doc) => (
              <div
                key={doc.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  fontSize: '12px',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#0f172a', fontWeight: 500 }}>
                  <FileText size={14} color="#2563eb" />
                  {doc.fileName}
                </span>
                <button
                  type="button"
                  onClick={() => setDocs((prev) => prev.filter((d) => d.id !== doc.id))}
                  style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', display: 'inline-flex' }}
                  title="Remove document"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: 600,
            color: '#1e293b',
            cursor: 'pointer',
          }}
        >
          <Upload size={14} />
          <span>Upload files</span>
          <input type="file" multiple accept="image/*,.pdf" onChange={handleFileUpload} style={{ display: 'none' }} />
        </label>
      </div>

      <div>
        <Button type="submit" variant="primary" icon={<Save size={16} />} disabled={saving}>
          {saving ? 'Updating...' : 'Update'}
        </Button>
      </div>
    </form>
  );
};
