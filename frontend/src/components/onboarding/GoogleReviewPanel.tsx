import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save, Star } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';
import { Input } from '../atoms/Input';

interface GoogleReviewPanelProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const GoogleReviewPanel: React.FC<GoogleReviewPanelProps> = ({ settings, onSaved, onNotify }) => {
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setGoogleReviewUrl(settings?.googleReviewUrl || '');
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await settingsApi.updateSettings({ googleReviewUrl: googleReviewUrl.trim() });
      if (res?.success) {
        onSaved(res.data);
        onNotify('Google Review link saved.');
      } else {
        onNotify('Failed to save Google Review link.');
      }
    } catch {
      onNotify('Failed to save Google Review link.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '580px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>Build Google Reviews</h3>
        <span style={{ padding: '2px 10px', borderRadius: '999px', backgroundColor: '#fef3c7', color: '#92400e', fontSize: '11px', fontWeight: 700 }}>
          Advanced feature
        </span>
      </div>
      <p style={{ margin: 0, fontSize: '13px', color: '#475569' }}>
        Get more business by building your Google reviews.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '14px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '13px', color: '#1e293b' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={15} color="#16a34a" />
          <span>Bring your lab on top of Google search to nearby patients.</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={15} color="#16a34a" />
          <span>Build more positive reviews and reduce negative review impact.</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={15} color="#16a34a" />
          <span>Get more patients by building a strong online presence.</span>
        </div>
      </div>

      <Input
        label="Google Business Review Link"
        value={googleReviewUrl}
        onChange={(e) => setGoogleReviewUrl(e.target.value)}
        placeholder="https://g.page/r/..."
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <Button variant="primary" icon={<Save size={16} />} onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save Review Link'}
        </Button>
        {googleReviewUrl && (
          <a
            href={googleReviewUrl}
            target="_blank"
            rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '13px', fontWeight: 600, color: '#2563eb', textDecoration: 'none' }}
          >
            <Star size={14} /> Test Link
          </a>
        )}
      </div>
    </div>
  );
};
