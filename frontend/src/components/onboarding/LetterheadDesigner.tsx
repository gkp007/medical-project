import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Info, Trash2, Upload } from 'lucide-react';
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
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'header' | 'footer' | 'left' | 'right' | null>(null);

  useEffect(() => {
    if (!draggingHandle) return;
    const handleMove = (e: PointerEvent) => {
      const box = previewBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (draggingHandle === 'header') {
        const relY = Math.max(0, Math.min(rect.height * 0.45, e.clientY - rect.top));
        const cm = Math.round(((relY / rect.height) * 29.7) * 100) / 100;
        setHeaderCm(Math.max(0, Math.min(13, cm)));
      } else if (draggingHandle === 'footer') {
        const relBottom = Math.max(0, Math.min(rect.height * 0.45, rect.bottom - e.clientY));
        const cm = Math.round(((relBottom / rect.height) * 29.7) * 100) / 100;
        setFooterCm(Math.max(0, Math.min(13, cm)));
      } else if (draggingHandle === 'left') {
        const relX = Math.max(0, Math.min(rect.width * 0.3, e.clientX - rect.left));
        const cm = Math.round(((relX / rect.width) * 21.0) * 100) / 100;
        setMarginLeftCm(Math.max(0, Math.min(6, cm)));
      } else if (draggingHandle === 'right') {
        const relRight = Math.max(0, Math.min(rect.width * 0.3, rect.right - e.clientX));
        const cm = Math.round(((relRight / rect.width) * 21.0) * 100) / 100;
        setMarginRightCm(Math.max(0, Math.min(6, cm)));
      }
    };
    const handleUp = () => setDraggingHandle(null);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingHandle]);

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
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / Math.max(1, img.height);
        setAspectOk(Math.abs(ratio - 210 / 297) < 0.15);

        // Resize to standard A4 1000x1414px and compress under 400KB
        const canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 1414;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 1000, 1414);
          ctx.drawImage(img, 0, 0, 1000, 1414);
          const resized = canvas.toDataURL('image/jpeg', 0.85);
          setImageUrl(resized);
        } else {
          setImageUrl(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleOpenLetterheadPdf = () => {
    if (!imageUrl) {
      onNotify('Upload a letterhead image first to preview Letterhead PDF.');
      return;
    }
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(
      `<!doctype html><html><head><title>Letterhead PDF</title><style>@page{size:A4;margin:0}body{margin:0;display:flex;justify-content:center;background:#fff}img{width:210mm;height:297mm;object-fit:contain}</style></head><body><img src="${imageUrl}" onload="window.print()" /></body></html>`
    );
    win.document.close();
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

  const headerPct = Math.min(45, (headerCm / 29.7) * 100);
  const footerPct = Math.min(45, (footerCm / 29.7) * 100);
  const leftPct = Math.min(30, (marginLeftCm / 21.0) * 100);
  const rightPct = Math.min(30, (marginRightCm / 21.0) * 100);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '250px minmax(300px, 1fr) 290px', gap: '24px', alignItems: 'start' }}>
      {/* LEFT COLUMN: Thumbnail, Upload, Margins */}
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {imageUrl && (
          <div style={{ position: 'relative', width: '92px', aspectRatio: '210 / 297', border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
            <img src={imageUrl} alt="Letterhead thumbnail" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            <button
              type="button"
              onClick={() => setImageUrl('')}
              title="Delete letterhead"
              style={{
                position: 'absolute',
                top: '4px',
                right: '4px',
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: 'none',
                backgroundColor: '#1d4ed8',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}

        <div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '4px',
              border: '1px solid #94a3b8',
              backgroundColor: '#f8fafc',
              fontSize: '12px',
              fontWeight: 600,
              color: '#0f172a',
              cursor: 'pointer',
            }}
          >
            <Upload size={13} />
            <span>Choose file</span>
            <input type="file" accept="image/jpeg,image/jpg,image/png" onChange={handleImageUpload} style={{ display: 'none' }} />
          </label>
          <div style={{ fontSize: '11px', color: '#64748b', marginTop: '5px' }}>
            (Supported file formats: jpeg, jpg, png)
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenLetterheadPdf}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: 'none', border: 'none', padding: 0, color: '#2563eb', fontSize: '13px', fontWeight: 500, cursor: 'pointer', textAlign: 'left' }}
        >
          <ExternalLink size={13} />
          <span>Letterhead PDF</span>
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '6px' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '12px' }}>Header height</label>
            <div style={{ position: 'relative' }}>
              <NumericInput
                type="number"
                step="0.01"
                min={0}
                max={15}
                className="input-control"
                style={{ paddingRight: '28px', height: '34px', fontSize: '13px' }}
                value={headerCm}
                onChange={(e) => setHeaderCm(Math.max(0, Number(e.target.value)))}
              />
              <span style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: '#64748b' }}>cm</span>
            </div>
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '12px' }}>Footer height</label>
            <div style={{ position: 'relative' }}>
              <NumericInput
                type="number"
                step="0.01"
                min={0}
                max={15}
                className="input-control"
                style={{ paddingRight: '28px', height: '34px', fontSize: '13px' }}
                value={footerCm}
                onChange={(e) => setFooterCm(Math.max(0, Number(e.target.value)))}
              />
              <span style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: '#64748b' }}>cm</span>
            </div>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: '#0f172a', fontSize: '13px', fontWeight: 500, cursor: 'pointer', padding: 0 }}
          >
            <span>More setting</span>
            {showMore ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showMore && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '12px' }}>Margin left (cm)</label>
                <NumericInput
                  type="number"
                  step="0.1"
                  min={0}
                  max={6}
                  className="input-control"
                  style={{ height: '32px', fontSize: '13px' }}
                  value={marginLeftCm}
                  onChange={(e) => setMarginLeftCm(Math.max(0, Math.min(6, Number(e.target.value))))}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '12px' }}>Margin right (cm)</label>
                <NumericInput
                  type="number"
                  step="0.1"
                  min={0}
                  max={6}
                  className="input-control"
                  style={{ height: '32px', fontSize: '13px' }}
                  value={marginRightCm}
                  onChange={(e) => setMarginRightCm(Math.max(0, Math.min(6, Number(e.target.value))))}
                />
              </div>
            </div>
          )}
        </div>

        <div>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Updating...' : 'Update Margins'}
          </Button>
        </div>
      </form>

      {/* CENTER COLUMN: A4 Aspect Banner & Full Visual Measurement Preview */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div
          style={{
            width: '100%',
            padding: '7px 12px',
            borderRadius: '4px',
            border: `1px solid ${aspectOk ? '#86efac' : '#fde68a'}`,
            backgroundColor: aspectOk ? '#f0fdf4' : '#fffbeb',
            color: aspectOk ? '#15803d' : '#b45309',
            fontSize: '12px',
            fontWeight: 600,
            textAlign: 'center',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
          }}
        >
          <CheckCircle2 size={14} />
          <span>
            {imageUrl
              ? aspectOk
                ? 'Letterhead image is in correct A4 aspect ratio.'
                : 'Image aspect ratio differs from A4 (21 × 29.7 cm).'
              : 'Upload a letterhead image (A4 21 cm × 29.7 cm) to preview margins.'}
          </span>
        </div>

        <div style={{ position: 'relative', width: '100%', maxWidth: '420px', paddingLeft: '78px' }}>
          {/* Red Header Measurement Label */}
          <div style={{ position: 'absolute', left: 0, top: `${headerPct / 2}%`, transform: 'translateY(-50%)', fontSize: '11px', fontWeight: 700, color: '#dc2626', whiteSpace: 'nowrap' }}>
            Header: {headerCm.toFixed(2)} cm
          </div>
          {/* Red Footer Measurement Label */}
          <div style={{ position: 'absolute', left: 0, bottom: `${footerPct / 2}%`, transform: 'translateY(50%)', fontSize: '11px', fontWeight: 700, color: '#dc2626', whiteSpace: 'nowrap' }}>
            Footer: {footerCm.toFixed(2)} cm
          </div>

          <div
            ref={previewBoxRef}
            style={{
              width: '100%',
              aspectRatio: '210 / 297',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              position: 'relative',
              overflow: 'hidden',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
              userSelect: 'none',
            }}
          >
            {imageUrl && (
              <img
                src={imageUrl}
                alt="Letterhead A4 preview"
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }}
              />
            )}
            {/* Draggable Top Header Line */}
            <div
              onPointerDown={(e) => { e.preventDefault(); setDraggingHandle('header'); }}
              title="Drag to adjust Header height"
              style={{
                position: 'absolute',
                top: `${headerPct}%`,
                left: 0,
                right: 0,
                height: '12px',
                transform: 'translateY(-6px)',
                cursor: 'ns-resize',
                display: 'flex',
                alignItems: 'center',
                zIndex: 4,
              }}
            >
              <div style={{ width: '100%', borderTop: '2px dashed #dc2626' }} />
            </div>
            {/* Draggable Bottom Footer Line */}
            <div
              onPointerDown={(e) => { e.preventDefault(); setDraggingHandle('footer'); }}
              title="Drag to adjust Footer height"
              style={{
                position: 'absolute',
                bottom: `${footerPct}%`,
                left: 0,
                right: 0,
                height: '12px',
                transform: 'translateY(6px)',
                cursor: 'ns-resize',
                display: 'flex',
                alignItems: 'center',
                zIndex: 4,
              }}
            >
              <div style={{ width: '100%', borderBottom: '2px dashed #dc2626' }} />
            </div>
            {/* Draggable Left Margin Line */}
            <div
              onPointerDown={(e) => { e.preventDefault(); setDraggingHandle('left'); }}
              title={`Drag to adjust Left margin (${marginLeftCm.toFixed(2)} cm)`}
              style={{
                position: 'absolute',
                left: `${leftPct}%`,
                top: 0,
                bottom: 0,
                width: '12px',
                transform: 'translateX(-6px)',
                cursor: 'ew-resize',
                display: 'flex',
                justifyContent: 'center',
                zIndex: 4,
              }}
            >
              <div style={{ height: '100%', borderLeft: marginLeftCm > 0 || showMore ? '1.5px dashed #2563eb' : '1px dashed rgba(37,99,235,0.3)' }} />
            </div>
            {/* Draggable Right Margin Line */}
            <div
              onPointerDown={(e) => { e.preventDefault(); setDraggingHandle('right'); }}
              title={`Drag to adjust Right margin (${marginRightCm.toFixed(2)} cm)`}
              style={{
                position: 'absolute',
                right: `${rightPct}%`,
                top: 0,
                bottom: 0,
                width: '12px',
                transform: 'translateX(6px)',
                cursor: 'ew-resize',
                display: 'flex',
                justifyContent: 'center',
                zIndex: 4,
              }}
            >
              <div style={{ height: '100%', borderRight: marginRightCm > 0 || showMore ? '1.5px dashed #2563eb' : '1px dashed rgba(37,99,235,0.3)' }} />
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Important information cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontSize: '14px', fontWeight: 600, color: '#1d4ed8', marginBottom: '2px' }}>
          Important information
        </div>
        {[
          'Please note down the settings before making any changes so that you can always restore the original settings.',
          'You can get JPG from your printer (or graphic designer) & upload here. Please ask for file size 100kb.',
          'Use a centimeter scale to measure header and footer height.',
          'Standard A4 size is 21 cm by 29.7 cm. Image will be resized to: 1000px by 1414px, max size allowed is 400kb.',
        ].map((text, idx) => (
          <div
            key={idx}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '12px 14px',
              borderRadius: '6px',
              border: '1px solid #e2e8f0',
              backgroundColor: '#ffffff',
              fontSize: '12px',
              lineHeight: 1.55,
              color: '#334155',
            }}
          >
            <Info size={16} color="#64748b" style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
