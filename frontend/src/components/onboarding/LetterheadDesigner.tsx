import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Save, Trash2, Upload } from 'lucide-react';
import { settingsApi } from '../../services/api';
import { Button } from '../atoms/Button';
import { NumericInput } from '../atoms/Input';

interface LetterheadDesignerProps {
  settings: any;
  onSaved: (updated: any) => void;
  onNotify: (msg: string) => void;
}

export const LetterheadDesigner: React.FC<LetterheadDesignerProps> = ({ settings, onSaved, onNotify }) => {
  const [imageUrl, setImageUrl] = useState<string>('');
  const [headerCm, setHeaderCm] = useState<number>(3.6);
  const [footerCm, setFooterCm] = useState<number>(2.73);
  const [marginLeftCm, setMarginLeftCm] = useState<number>(0);
  const [marginRightCm, setMarginRightCm] = useState<number>(0);
  const [showMore, setShowMore] = useState<boolean>(false);
  const [aspectOk, setAspectOk] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!settings) return;
    let cfg: any = {};
    try {
      cfg = settings.letterheadConfig ? JSON.parse(settings.letterheadConfig) : {};
    } catch {}
    setImageUrl(cfg.imageUrl || settings.logoUrl || '');
    setHeaderCm(cfg.headerHeightCm ?? (settings.headerMarginMm ? Number((settings.headerMarginMm / 10).toFixed(2)) : 3.6));
    setFooterCm(cfg.footerHeightCm ?? (settings.footerMarginMm ? Number((settings.footerMarginMm / 10).toFixed(2)) : 2.73));
    setMarginLeftCm(cfg.marginLeftCm ?? (settings.leftMarginMm ? Number((settings.leftMarginMm / 10).toFixed(2)) : 0));
    setMarginRightCm(cfg.marginRightCm ?? (settings.rightMarginMm ? Number((settings.rightMarginMm / 10).toFixed(2)) : 0));
  }, [settings]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/image\/(jpeg|jpg|png)/i.test(file.type)) {
      onNotify('Supported file formats: jpeg, jpg, png.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / Math.max(1, img.height);
        setAspectOk(Math.abs(ratio - 210 / 297) < 0.15);
      };
      img.src = dataUrl;
      setImageUrl(dataUrl);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const config = {
        imageUrl,
        headerHeightCm: headerCm,
        footerHeightCm: footerCm,
        marginLeftCm,
        marginRightCm,
      };
      const res = await settingsApi.updateSettings({
        logoUrl: imageUrl || null,
        headerMarginMm: Math.round(headerCm * 10),
        footerMarginMm: Math.round(footerCm * 10),
        leftMarginMm: Math.round(marginLeftCm * 10),
        rightMarginMm: Math.round(marginRightCm * 10),
        letterheadConfig: JSON.stringify(config),
      });
      if (res?.success) {
        onSaved(res.data);
        onNotify('Letterhead margins and image saved.');
      } else {
        onNotify('Failed to save letterhead settings.');
      }
    } catch {
      onNotify('Failed to save letterhead settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px', alignItems: 'start' }}>
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ padding: '14px', border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#f8fafc' }}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '8px' }}>
            Upload Letterhead Image
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
              <Upload size={14} />
              <span>Choose file</span>
              <input type="file" accept="image/jpeg,image/jpg,image/png" onChange={handleImageUpload} style={{ display: 'none' }} />
            </label>
            {imageUrl && (
              <button
                type="button"
                onClick={() => setImageUrl('')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fecaca', backgroundColor: '#fef2f2', color: '#dc2626', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
              >
                <Trash2 size={13} />
                <span>Remove</span>
              </button>
            )}
          </div>
          <div style={{ fontSize: '11px', color: '#64748b', marginTop: '6px' }}>
            (Supported file formats: jpeg, jpg, png)
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div className="form-group">
            <label className="form-label">Header height (cm) <span className="required">*</span></label>
            <NumericInput
              type="number"
              step="0.01"
              min={0}
              max={15}
              className="input-control"
              value={headerCm}
              onChange={(e) => setHeaderCm(Math.max(0, Number(e.target.value)))}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Footer height (cm) <span className="required">*</span></label>
            <NumericInput
              type="number"
              step="0.01"
              min={0}
              max={15}
              className="input-control"
              value={footerCm}
              onChange={(e) => setFooterCm(Math.max(0, Number(e.target.value)))}
            />
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: '#2563eb', fontSize: '13px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
          >
            <span>More setting</span>
            {showMore ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showMore && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '10px' }}>
              <div className="form-group">
                <label className="form-label">Margin left (cm)</label>
                <NumericInput
                  type="number"
                  step="0.1"
                  min={0}
                  max={6}
                  className="input-control"
                  value={marginLeftCm}
                  onChange={(e) => setMarginLeftCm(Math.max(0, Math.min(6, Number(e.target.value))))}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Margin right (cm)</label>
                <NumericInput
                  type="number"
                  step="0.1"
                  min={0}
                  max={6}
                  className="input-control"
                  value={marginRightCm}
                  onChange={(e) => setMarginRightCm(Math.max(0, Math.min(6, Number(e.target.value))))}
                />
              </div>
            </div>
          )}
        </div>

        <div>
          <Button type="submit" variant="primary" icon={<Save size={16} />} disabled={saving}>
            {saving ? 'Updating...' : 'Update Margins'}
          </Button>
        </div>

        <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '12px', color: '#475569', lineHeight: 1.6 }}>
          <strong>Important information:</strong>
          <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
            <li>Recommended A4 aspect ratio: 21 × 29.7 cm (1000 × 1414 px, under 400 KB).</li>
            <li>Margins are measured in centimetres (cm) and synced to report PDFs.</li>
          </ul>
        </div>
      </form>

      {/* Live A4 Preview */}
      <div>
        {imageUrl && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: aspectOk ? '#15803d' : '#b45309', marginBottom: '8px' }}>
            <CheckCircle2 size={14} />
            <span>{aspectOk ? 'Letterhead image is in correct A4 aspect ratio.' : 'Image aspect ratio differs from A4 (21 × 29.7 cm).'}</span>
          </div>
        )}
        <div
          style={{
            width: '100%',
            maxWidth: '320px',
            aspectRatio: '210 / 297',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            backgroundColor: '#ffffff',
            position: 'relative',
            overflow: 'hidden',
            boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {imageUrl && (
            <img src={imageUrl} alt="Letterhead preview" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.3 }} />
          )}
          <div style={{ position: 'relative', zIndex: 1, height: `${Math.min(35, headerCm * 3.36)}%`, borderBottom: '2px dashed #2563eb', backgroundColor: 'rgba(219, 234, 254, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700, color: '#1d4ed8' }}>
            Header: {headerCm.toFixed(2)} cm
          </div>
          <div style={{ position: 'relative', zIndex: 1, flex: 1, padding: `8px ${Math.max(8, marginRightCm * 6)}px 8px ${Math.max(8, marginLeftCm * 6)}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', color: '#64748b', textAlign: 'center' }}>
            Report Body Content Area<br />(L: {marginLeftCm} cm / R: {marginRightCm} cm)
          </div>
          <div style={{ position: 'relative', zIndex: 1, height: `${Math.min(35, footerCm * 3.36)}%`, borderTop: '2px dashed #2563eb', backgroundColor: 'rgba(219, 234, 254, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700, color: '#1d4ed8' }}>
            Footer: {footerCm.toFixed(2)} cm
          </div>
        </div>
      </div>
    </div>
  );
};
