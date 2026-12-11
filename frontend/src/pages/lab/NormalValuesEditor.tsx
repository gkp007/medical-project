import React, { useEffect, useState } from 'react';
import { mastersApi, pathologyApi } from '../../services/api';

type Range = { source?: string; sourceWorkbook?: string; sourceSheet?: string; sourceRow?: number; sourceUrl?: string; sourceNote?: string; lowerOperator?: string; upperOperator?: string; clinicalContext?: string; gender: string; minAge: string | number; minAgeUnit: string; maxAge: string | number; maxAgeUnit: string; lowerBound: string | number; upperBound: string | number; displayRange: string; panicLower?: number | null; panicUpper?: number | null };
const emptyRange = (): Range => ({ gender: 'Any', minAge: 0, minAgeUnit: 'Years', maxAge: 120, maxAgeUnit: 'Years', lowerBound: '', upperBound: '', displayRange: '' });

export function NormalValuesEditor({ testId, parameterId, name, caseId, snapshot, onClose, onSaved }: { testId: string; parameterId: string; name: string; caseId?: string; snapshot?: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [ranges, setRanges] = useState<Range[]>([]);
  const [kind, setKind] = useState<'text' | 'numeric_range'>('numeric_range');
  const [normal, setNormal] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const source = snapshot && caseId ? pathologyApi.getParams(caseId) : mastersApi.getTestById(testId);
    source.then(res => {
      if (!res.success) throw new Error(res.message || 'Could not load this parameter.');
      const test = snapshot ? res.data?.tests?.find((t: any) => t.testId === testId) : res.data;
      const param = test?.parameters?.find((p: any) => p.id === parameterId);
      if (!param) throw new Error('This parameter was not found in the test master.');
      if (!live) return;
      const rows = param.ranges || [];
      const text = rows[0]?.selectType === 'text';
      setKind(text ? 'text' : 'numeric_range');
      setNormal(text ? (rows[0]?.textualNormal || rows[0]?.displayRange || '') : '');
      setRanges(rows.length && !text ? rows.map((r: any) => ({ ...r, minAgeUnit: r.minAgeUnit || 'Years', maxAgeUnit: r.maxAgeUnit || 'Years', displayRange: r.displayRange || '' })) : [emptyRange()]);
    }).catch(e => { if (live) setError(e.message || 'Could not load this parameter.'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [testId, parameterId, caseId, snapshot]);
  const update = (index: number, key: keyof Range, value: string) => setRanges(rows => rows.map((r, i) => {
    if (i !== index) return r;
    const next = { ...r, [key]: value };
    if (key === 'lowerOperator' || key === 'upperOperator') next.displayRange = '';
    if ((key === 'lowerBound' || key === 'upperBound') && r.displayRange === `${r.lowerBound} - ${r.upperBound}`) next.displayRange = `${next.lowerBound} - ${next.upperBound}`;
    return next;
  }));
  const save = async () => {
    setSaving(true); setError('');
    try {
      const data = { parameterId, selectType: kind, textualNormal: normal, ranges: ranges.map(r => ({ ...r, lowerBound: r.lowerOperator === 'none' ? 0 : r.lowerBound, upperBound: r.upperOperator === 'none' ? 0 : r.upperBound })) };
      const result = snapshot && caseId ? await pathologyApi.updateSnapshotNormalValues(caseId, parameterId, data) : await mastersApi.updateNormalValues(testId, data);
      if (!result.success) throw new Error(result.message || 'Could not save normal values.');
      await onSaved();
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save normal values.'); }
    finally { setSaving(false); }
  };
  const controlStyle: React.CSSProperties = {
    height: '34px',
    padding: '0 8px',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    fontSize: '13px',
    color: '#0f172a',
    backgroundColor: '#ffffff',
    outline: 'none',
  };

  return <div role="presentation" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.55)', backdropFilter: 'blur(2px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
    <div role="dialog" aria-modal="true" aria-labelledby="normal-title" style={{ background: '#ffffff', borderRadius: 10, width: 'min(1140px, 100%)', maxHeight: '90vh', overflow: 'auto', padding: '22px 24px', boxShadow: '0 20px 35px -5px rgba(15,23,42,0.22)', border: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '12px', borderBottom: '1px solid #e2e8f0', marginBottom: '14px' }}>
        <div>
          <h2 id="normal-title" style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: 0 }}>Normal value – {name}</h2>
          <p style={{ color: '#64748b', fontSize: '13px', margin: '4px 0 0' }}>{snapshot ? 'Changes apply to this bill’s report.' : 'Changes update the test master and apply to reports using this parameter.'}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" disabled={saving} style={{ width: '32px', height: '32px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#f8fafc', color: '#475569', cursor: 'pointer', fontSize: '14px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
      </div>
      {error && <p role="alert" style={{ color: '#b91c1c', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', padding: '8px 12px', fontSize: '13px', marginBottom: '12px' }}>{error}</p>}
      {loading ? <p style={{ color: '#475569', fontSize: '13px', padding: '16px 0' }}>Loading parameter…</p> : <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxWidth: '280px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
            Type
            <select className="select-control" value={kind} onChange={e => setKind(e.target.value as typeof kind)} style={{ ...controlStyle, width: '100%', marginTop: '4px' }}>
              <option value="numeric_range">Numeric range</option>
              <option value="text">Text</option>
            </select>
          </label>
        </div>
        {kind === 'text' ? (
          <div style={{ marginTop: '14px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155' }}>
              Normal text
              <input className="input-control" value={normal} onChange={e => setNormal(e.target.value)} style={{ ...controlStyle, width: '100%', marginTop: '4px', padding: '0 10px' }} />
            </label>
          </div>
        ) : (
          <div style={{ marginTop: '16px' }}>
            <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
              <table style={{ width: '100%', minWidth: 920, borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Sex</th>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Context</th>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Min. age</th>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Max. age</th>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Lower value</th>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Upper value</th>
                    <th style={{ padding: '10px 10px', fontWeight: 700 }}>Displayed in report</th>
                    <th style={{ padding: '10px 10px', width: '90px' }} />
                  </tr>
                </thead>
                <tbody>
                  {ranges.map((r, i) => (
                    <tr key={i} style={{ borderBottom: i === ranges.length - 1 ? 'none' : '1px solid #f1f5f9', verticalAlign: 'top' }}>
                      <td style={{ padding: '10px' }}>
                        <select aria-label={`Sex ${i + 1}`} value={r.gender} onChange={e => update(i, 'gender', e.target.value)} style={{ ...controlStyle, minWidth: '82px' }}>
                          {['Any', 'Male', 'Female', 'Other'].map(v => <option key={v}>{v}</option>)}
                        </select>
                      </td>
                      <td style={{ padding: '10px' }}>
                        <select aria-label={`Context ${i + 1}`} value={r.clinicalContext || 'any'} onChange={e => update(i, 'clinicalContext', e.target.value)} style={{ ...controlStyle, minWidth: '110px' }}>
                          <option value="any">Any</option>
                          <option value="non_pregnant">Non-pregnant</option>
                          <option value="pregnant">Pregnant</option>
                        </select>
                      </td>
                      {(['minAge', 'maxAge'] as const).map(key => (
                        <td key={key} style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <input aria-label={`${key} ${i + 1}`} type="number" min="0" step="1" value={r[key]} onChange={e => update(i, key, e.target.value)} style={{ ...controlStyle, width: '62px', textAlign: 'right' }} />
                            <select aria-label={`${key} unit ${i + 1}`} value={r[`${key}Unit`]} onChange={e => update(i, `${key}Unit`, e.target.value)} style={{ ...controlStyle, width: '78px' }}>
                              {['Days', 'Months', 'Years'].map(v => <option key={v}>{v}</option>)}
                            </select>
                          </div>
                        </td>
                      ))}
                      {(['lowerBound', 'upperBound'] as const).map(key => {
                        const opKey = key === 'lowerBound' ? 'lowerOperator' : 'upperOperator';
                        const op = r[opKey] || (key === 'lowerBound' ? 'gte' : 'lte');
                        return (
                          <td key={key} style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <select aria-label={`${key} comparison ${i + 1}`} value={op} onChange={e => update(i, opKey, e.target.value)} style={{ ...controlStyle, width: '64px' }}>
                                <option value="none">None</option>
                                {key === 'lowerBound' ? <><option value="gte">&gt;=</option><option value="gt">&gt;</option></> : <><option value="lte">&lt;=</option><option value="lt">&lt;</option></>}
                              </select>
                              <input aria-label={`${key} ${i + 1}`} type="number" step="any" disabled={op === 'none'} value={r[key]} onChange={e => update(i, key, e.target.value)} style={{ ...controlStyle, width: '78px', textAlign: 'right', backgroundColor: op === 'none' ? '#f1f5f9' : '#ffffff' }} />
                            </div>
                          </td>
                        );
                      })}
                      <td style={{ padding: '10px', minWidth: '150px' }}>
                        <input aria-label={`Report display ${i + 1}`} value={r.displayRange} onChange={e => update(i, 'displayRange', e.target.value)} placeholder={`${r.lowerBound} - ${r.upperBound}`} style={{ ...controlStyle, width: '100%' }} />
                        {(r.sourceWorkbook || r.source) && <small style={{ display: 'block', color: '#64748b', fontSize: '11px', marginTop: '4px' }}>{r.sourceWorkbook || r.source}{r.sourceSheet ? ` · ${r.sourceSheet}${r.sourceRow ? `, row ${r.sourceRow}` : ''}` : ''}{r.sourceNote ? ` · ${r.sourceNote}` : ''}</small>}
                      </td>
                      <td style={{ padding: '10px' }}>
                        <button type="button" aria-label={`Remove range ${i + 1}`} onClick={() => setRanges(rows => rows.filter((_, n) => n !== i))} style={{ height: '34px', padding: '0 10px', borderRadius: '6px', border: '1px solid #fecaca', backgroundColor: '#fef2f2', color: '#dc2626', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" onClick={() => setRanges(rows => [...rows, emptyRange()])} style={{ marginTop: '12px', padding: '6px 14px', borderRadius: '6px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', color: '#1d4ed8', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>+ Add range</button>
            <p style={{ color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px 12px', fontSize: '12px', lineHeight: 1.5, marginTop: '12px', marginBottom: 0 }}>
              Select pregnancy context on the report when applicable. If context is unknown, overlapping context-specific ranges are not selected. Minimum age is inclusive; maximum age is exclusive. Use adjacent ages for consecutive ranges.
            </p>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', paddingTop: '14px', borderTop: '1px solid #e2e8f0' }}>
          <button type="button" onClick={onClose} disabled={saving} style={{ padding: '8px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#334155', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
          <button className="btn-primary" type="button" onClick={save} disabled={saving} style={{ padding: '8px 18px', borderRadius: '6px', border: 'none', backgroundColor: '#0284c7', color: '#ffffff', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>{saving ? 'Saving…' : 'Update'}</button>
        </div>
      </>}
    </div>
  </div>;
}
