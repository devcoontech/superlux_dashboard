import { useState } from 'react';
import { FiPaperclip } from 'react-icons/fi';
import { api, fetchBlobUrl, useApi } from '../../lib/api';
import { useAction } from '../../lib/hooks';
import { ErrorBox } from '../../components/feedback';
import { fmtDateTime } from '../../lib/format';

type Ev = { id: string; contentType: string; fileName: string | null; createdAt: string; uploadedBy: string | null };

/** Supporting evidence for an additional charge (photos of cleaning or damage, receipts). Stored privately. */
export function ChargeEvidence({ charge }: { charge: { id: string; description: string } }) {
  const { data, reload } = useApi<{ items: Ev[] }>(`/charges/${charge.id}/evidence`);
  const { run, busy, error } = useAction();
  const [inputId] = useState(() => 'ev-' + charge.id);
  const upload = (file: File) => run(async () => {
    const form = new FormData();
    form.append('file', file);
    await api(`/charges/${charge.id}/evidence`, { form });
    reload();
  }, 'Evidence uploaded');
  const open = (e: Ev) => run(async () => { const url = await fetchBlobUrl(`/charge-evidence/${e.id}`); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000); });
  return (
    <div className="list-item" style={{ alignItems: 'flex-start' }}>
      <div style={{ flex: 1 }}>
        <div>{charge.description}</div>
        {data?.items.length ? data.items.map((e) => (
          <button key={e.id} className="link-btn small" style={{ display: 'block' }} onClick={() => open(e)}><FiPaperclip /> {e.fileName ?? e.contentType} · {e.uploadedBy ?? ''} · {fmtDateTime(e.createdAt)}</button>
        )) : <div className="muted small">No evidence attached</div>}
        <ErrorBox error={error} />
      </div>
      <label htmlFor={inputId} className="btn sm" aria-disabled={busy}>{busy ? 'Uploading…' : 'Attach photo or PDF'}</label>
      <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
    </div>
  );
}
