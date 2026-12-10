import React, { useEffect, useState } from 'react';
import { publicApi } from '../../services/api';

export const SharedReportPage: React.FC = () => {
  const [token] = useState(() => window.location.hash.slice(1));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { window.history.replaceState(null, '', window.location.pathname); }, []);
  const download = async () => {
    setBusy(true); setMessage('');
    try {
      const blob = await publicApi.downloadSharedReport(token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'lab-report.pdf'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { setMessage('This report link is invalid or expired. Please request a new link from the laboratory.'); }
    finally { setBusy(false); }
  };
  return <main style={{ maxWidth: 560, margin: '64px auto', padding: 24, fontFamily: 'sans-serif' }}>
    <h1>Laboratory report</h1>
    <p>This secure report link expires 15 minutes after it is created.</p>
    <button type="button" onClick={download} disabled={!token || busy}>{busy ? 'Preparing report…' : 'Download report'}</button>
    {(!token || message) && <p role="alert">{message || 'This report link is invalid or expired.'}</p>}
  </main>;
};
