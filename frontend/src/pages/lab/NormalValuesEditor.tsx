import React, { useEffect, useState } from 'react';
import { mastersApi } from '../../services/api';

type Range = { gender: string; minAge: string | number; minAgeUnit: string; maxAge: string | number; maxAgeUnit: string; lowerBound: string | number; upperBound: string | number; displayRange: string; panicLower?: number | null; panicUpper?: number | null };
const emptyRange = (): Range => ({ gender: 'Any', minAge: 0, minAgeUnit: 'Years', maxAge: 120, maxAgeUnit: 'Years', lowerBound: '', upperBound: '', displayRange: '' });

export function NormalValuesEditor({ testId, parameterId, name, onClose, onSaved }: { testId: string; parameterId: string; name: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [ranges, setRanges] = useState<Range[]>([]);
  const [kind, setKind] = useState<'text' | 'numeric_range'>('numeric_range');
  const [normal, setNormal] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    mastersApi.getTestById(testId).then(res => {
      const param = res.data?.parameters?.find((p: any) => p.id === parameterId);
      if (!param) throw new Error('This parameter was not found in the test master.');
      if (!live) return;
      const rows = param.ranges || [];
      const text = rows[0]?.selectType === 'text';
      setKind(text ? 'text' : 'numeric_range');
      setNormal(text ? (rows[0]?.displayRange || '') : '');
      setRanges(rows.length && !text ? rows.map((r: any) => ({ ...r, minAgeUnit: r.minAgeUnit || 'Years', maxAgeUnit: r.maxAgeUnit || 'Years', displayRange: r.displayRange || '' })) : [emptyRange()]);
    }).catch(e => { if (live) setError(e.message || 'Could not load this parameter.'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [testId, parameterId]);
  const update = (index: number, key: keyof Range, value: string) => setRanges(rows => rows.map((r, i) => {
    if (i !== index) return r;
    const next = { ...r, [key]: value };
    if ((key === 'lowerBound' || key === 'upperBound') && r.displayRange === `${r.lowerBound} - ${r.upperBound}`) next.displayRange = `${next.lowerBound} - ${next.upperBound}`;
    return next;
  }));
  const save = async () => {
    setSaving(true); setError('');
    try {
      await mastersApi.updateNormalValues(testId, { parameterId, selectType: kind, textualNormal: normal, ranges });
      await onSaved();
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save normal values.'); }
    finally { setSaving(false); }
  };
  return <div role="presentation" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.55)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
    <div role="dialog" aria-modal="true" aria-labelledby="normal-title" style={{ background: 'white', borderRadius: 8, width: 'min(1100px, 100%)', maxHeight: '90vh', overflow: 'auto', padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 id="normal-title" style={{ fontSize: 18 }}>Normal value – {name}</h2><button type="button" onClick={onClose} aria-label="Close" disabled={saving}>✕</button></div>
      <p style={{ color: '#64748b' }}>Changes update the test master and apply to reports using this parameter.</p>
      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      {loading ? <p>Loading parameter…</p> : <>
        <label>Type <select className="select-control" value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="numeric_range">Numeric range</option><option value="text">Text</option></select></label>
        {kind === 'text' ? <p><label>Normal text <input className="input-control" value={normal} onChange={e => setNormal(e.target.value)} /></label></p> : <div style={{ overflowX: 'auto', marginTop: 16 }}><table style={{ width: '100%', minWidth: 850, textAlign: 'left' }}><thead><tr><th>Sex</th><th>Min. age</th><th>Max. age</th><th>Lower value</th><th>Upper value</th><th>Displayed in report</th><th /></tr></thead><tbody>{ranges.map((r, i) => <tr key={i}>
          <td><select aria-label={`Sex ${i + 1}`} value={r.gender} onChange={e => update(i, 'gender', e.target.value)}>{['Any', 'Male', 'Female', 'Other'].map(v => <option key={v}>{v}</option>)}</select></td>
          {(['minAge', 'maxAge'] as const).map(key => <td key={key}><input aria-label={`${key} ${i + 1}`} type="number" min="0" step="1" value={r[key]} onChange={e => update(i, key, e.target.value)} style={{ width: 65 }} /><select aria-label={`${key} unit ${i + 1}`} value={r[`${key}Unit`]} onChange={e => update(i, `${key}Unit`, e.target.value)}>{['Days', 'Months', 'Years'].map(v => <option key={v}>{v}</option>)}</select></td>)}
          {(['lowerBound', 'upperBound'] as const).map(key => <td key={key}><input aria-label={`${key} ${i + 1}`} type="number" step="any" value={r[key]} onChange={e => update(i, key, e.target.value)} style={{ width: 90 }} /></td>)}
          <td><input aria-label={`Report display ${i + 1}`} value={r.displayRange} onChange={e => update(i, 'displayRange', e.target.value)} placeholder={`${r.lowerBound} - ${r.upperBound}`} /></td><td><button type="button" aria-label={`Remove range ${i + 1}`} onClick={() => setRanges(rows => rows.filter((_, n) => n !== i))}>Remove</button></td>
        </tr>)}</tbody></table><button type="button" onClick={() => setRanges(rows => [...rows, emptyRange()])} style={{ marginTop: 12 }}>+ Add range</button><p style={{ color: '#64748b' }}>Minimum age is inclusive; maximum age is exclusive. Use adjacent ages for consecutive ranges.</p></div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 20 }}><button className="btn-primary" type="button" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Update'}</button><button type="button" onClick={onClose} disabled={saving}>Cancel</button></div>
      </>}
    </div>
  </div>;
}
