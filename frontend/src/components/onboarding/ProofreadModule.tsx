import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Edit2, Search } from 'lucide-react';
import { mastersApi } from '../../services/api';
import { Modal } from '../atoms/Modal';
import { NormalValuesEditor } from '../../pages/lab/NormalValuesEditor';

interface ProofreadModuleProps {
  onNotify?: (msg: string) => void;
}

function formatRangeSummary(ranges: any[]): Array<{ group: string; lines: string[] }> {
  if (!Array.isArray(ranges) || ranges.length === 0) return [];
  const grouped = new Map<string, string[]>();
  for (const r of ranges) {
    let meta: any = {};
    if (r.textualNormal && String(r.textualNormal).startsWith('{')) {
      try { meta = JSON.parse(r.textualNormal); } catch {}
    } else if (r.textualNormal) {
      const list = grouped.get('M/F') || [];
      list.push(String(r.textualNormal));
      grouped.set('M/F', list);
      continue;
    }

    const gRaw = String(r.gender || 'Any').toLowerCase();
    const gLabel = gRaw === 'male' || gRaw === 'm' ? 'M' : gRaw === 'female' || gRaw === 'f' ? 'F' : 'M/F';
    const minU = (meta.minAgeUnit || 'Years')[0].toUpperCase();
    const maxU = (meta.maxAgeUnit || 'Years')[0].toUpperCase();
    const ageTag = `(${r.minAge ?? 0}${minU} - ${r.maxAge ?? 120}${maxU})`;
    const valStr = meta.displayRange || `${r.lowerBound ?? ''} - ${r.upperBound ?? ''}`;
    const line = `${valStr} ${ageTag}`;
    const list = grouped.get(gLabel) || [];
    list.push(line);
    grouped.set(gLabel, list);
  }
  return Array.from(grouped.entries()).map(([group, lines]) => ({ group, lines }));
}

export const ProofreadModule: React.FC<ProofreadModuleProps> = ({ onNotify }) => {
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('Haematology');
  const [tests, setTests] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [editingTarget, setEditingTarget] = useState<{ testId: string; parameterId: string; name: string } | null>(null);
  const [verifiedIds, setVerifiedIds] = useState<Record<string, boolean>>({});

  const loadData = async () => {
    setLoading(true);
    try {
      const [catRes, testRes] = await Promise.all([
        mastersApi.listCategories().catch(() => null),
        mastersApi.listTests({ limit: 500 }),
      ]);
      const testRows: any[] = Array.isArray(testRes?.data) ? testRes.data : (testRes?.data?.tests || []);
      setTests(testRows);

      const catNames: string[] = Array.isArray(catRes?.data)
        ? catRes.data.map((c: any) => String(c.name || c.department || '').trim()).filter(Boolean)
        : [];
      const testCatNames = Array.from(new Set(testRows.map((t) => String(t.department || t.category || '').trim()).filter(Boolean)));
      const mergedCats = catNames.length > 0
        ? [...catNames, ...testCatNames.filter((c) => !catNames.includes(c))]
        : testCatNames;
      setCategories(mergedCats);
      if (mergedCats.length > 0 && !mergedCats.includes(selectedCategory)) {
        setSelectedCategory(mergedCats[0]);
      }
    } catch {
      onNotify?.('Failed to load tests for proofreading.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredTests = useMemo(() => {
    const catLower = selectedCategory.toLowerCase();
    const q = search.trim().toLowerCase();
    return tests.filter((t) => {
      const dept = String(t.department || t.category || '').trim().toLowerCase();
      if (catLower && dept !== catLower) return false;
      if (q && !String(t.name || '').toLowerCase().includes(q) && !String(t.code || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tests, selectedCategory, search]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Category Pills */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
        <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginRight: '6px' }}>
          Select category:
        </span>
        {categories.map((cat) => {
          const active = cat === selectedCategory;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              style={{
                padding: '5px 12px',
                borderRadius: '4px',
                fontSize: '13px',
                fontWeight: active ? 600 : 500,
                border: 'none',
                backgroundColor: active ? '#1d4ed8' : 'transparent',
                color: active ? '#ffffff' : '#1e293b',
                cursor: 'pointer',
              }}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Important Verification Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '10px 14px',
          borderRadius: '6px',
          backgroundColor: '#fef2f2',
          border: '1px solid #fecaca',
          color: '#b91c1c',
          fontSize: '13px',
          fontWeight: 500,
        }}
      >
        <AlertTriangle size={16} color="#dc2626" style={{ flexShrink: 0 }} />
        <span>
          <strong>IMPORTANT:</strong> It is required that you verify and update the normal values according to your needs.
        </span>
      </div>

      {/* Category Heading + Search */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <h2 style={{ fontSize: '20px', fontWeight: 700, color: '#0f172a', margin: 0 }}>
          {selectedCategory} tests ({filteredTests.length})
        </h2>
        <div style={{ position: 'relative', width: '280px' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder={`Search in ${selectedCategory}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-control"
            style={{ paddingLeft: '30px', height: '34px', fontSize: '13px' }}
          />
        </div>
      </div>

      {/* Live Parameter Cards */}
      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
          Loading {selectedCategory} tests from database...
        </div>
      ) : filteredTests.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', border: '1px dashed #cbd5e1', borderRadius: '8px', fontSize: '13px' }}>
          No tests found in {selectedCategory}.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredTests.map((t) => {
            const params: any[] = Array.isArray(t.parameters) && t.parameters.length > 0
              ? t.parameters
              : [{ id: t.id, name: t.name, unit: t.unit, ranges: [] }];

            return (
              <div
                key={t.id}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                {params.map((pm) => {
                  const grouped = formatRangeSummary(pm.ranges || []);
                  const isVerified = Boolean(verifiedIds[pm.id]);
                  return (
                    <div
                      key={pm.id}
                      style={{
                        borderBottom: params.length > 1 ? '1px solid #f1f5f9' : 'none',
                        paddingBottom: params.length > 1 ? '10px' : 0,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '6px' }}>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span>
                            {pm.name || t.name}
                            {pm.unit ? ` (${pm.unit})` : t.unit ? ` (${t.unit})` : ''}
                          </span>
                          {isVerified && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#15803d', backgroundColor: '#dcfce7', padding: '2px 8px', borderRadius: '999px', fontWeight: 600 }}>
                              <CheckCircle2 size={12} /> Verified
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingTarget({ testId: t.id, parameterId: pm.id, name: pm.name || t.name })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            background: 'none',
                            border: 'none',
                            color: '#2563eb',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <Edit2 size={13} />
                          <span>Edit normal values</span>
                        </button>
                      </div>

                      {grouped.length === 0 ? (
                        <div style={{ paddingLeft: '14px', borderLeft: '2px solid #e2e8f0', fontSize: '12px', color: '#94a3b8' }}>
                          Not specified
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '14px', borderLeft: '2px solid #cbd5e1' }}>
                          {grouped.map((g) => (
                            <div key={g.group} style={{ fontSize: '12px', color: '#334155' }}>
                              <div style={{ fontWeight: 600, color: '#475569', marginBottom: '2px' }}>{g.group}</div>
                              {g.lines.map((line, i) => (
                                <div key={i} style={{ paddingLeft: '10px', color: '#1e293b', lineHeight: 1.5 }}>
                                  {line}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Normal Values Modal */}
      {editingTarget && (
        <Modal
          isOpen
          onClose={() => setEditingTarget(null)}
          title={`Normal value — ${editingTarget.name}`}
          size="xl"
        >
          <NormalValuesEditor
            testId={editingTarget.testId}
            parameterId={editingTarget.parameterId}
            name={editingTarget.name}
            onClose={() => setEditingTarget(null)}
            onSaved={async () => {
              setVerifiedIds((prev) => ({ ...prev, [editingTarget.parameterId]: true }));
              await loadData();
              onNotify?.(`Updated normal values for ${editingTarget.name}.`);
            }}
          />
        </Modal>
      )}
    </div>
  );
};
