import { useState } from 'react';
import { FiActivity, FiAlertOctagon, FiArchive, FiCheckCircle, FiDatabase, FiDownload, FiMail, FiRefreshCw, FiSearch, FiXCircle, FiZap } from 'react-icons/fi';
import { api, downloadAuthed, qs, useApi } from '../../lib/api';
import { SelectField, TextField } from '../../components/forms';
import { useAction, useDebounced } from '../../lib/hooks';
import { Pager } from '../../components/Pager';
import { ErrorBox, Loading } from '../../components/feedback';
import { Badge, Drawer, Empty, Panel, Stat, Tabs } from '../../components/ui';
import { useToast } from '../../components/toast';
import { fmtDateTime } from '../../lib/format';
import { go } from '../../lib/nav';

/*
 * System Monitoring & Logs: integration health with live tests, the centralized structured logs (filters, search,
 * detail, retry, export, archive), and payment webhook processing.
 */

export type LogRow = {
  id: number; createdAt: string; level: 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL'; module: string; operation: string; status: string | null; message: string;
  errorCode: string | null; errorMessage: string | null; errorType: 'temporary' | 'permanent' | null; bookingRef: string | null; customerId: string | null;
  transactionId: string | null; recipient: string | null; provider: string | null; correlationId: string | null; durationMs: number | null; environment: string;
  retryKind: string | null; retryRef: string | null; archived: boolean;
};

const LEVEL_TONE: Record<string, string> = { DEBUG: 'draft', INFO: 'in_progress', WARNING: 'pending', ERROR: 'failed', CRITICAL: 'failed' };
export const LevelBadge = ({ level }: { level: string }) => <Badge status={LEVEL_TONE[level] ?? 'draft'} label={level === 'CRITICAL' ? '‼ CRITICAL' : level} />;

const CATEGORY_TABS: { value: string; label: string }[] = [
  { value: 'all', label: 'All logs' }, { value: 'booking', label: 'Booking' }, { value: 'payments', label: 'Payments' }, { value: 'stripe', label: 'Stripe' },
  { value: 'paypal', label: 'PayPal' }, { value: 'klarna', label: 'Klarna' }, { value: 'smtp', label: 'SMTP' }, { value: 'emails', label: 'Emails' },
  { value: 'google', label: 'Google APIs' }, { value: 'feedback', label: 'Feedback' }, { value: 'invoices', label: 'Invoices' }, { value: 'notifications', label: 'Notifications' },
  { value: 'admin', label: 'Admin activity' }, { value: 'database', label: 'Database' }, { value: 'jobs', label: 'Background jobs' }, { value: 'errors', label: 'Application errors' },
];

export default function Monitoring() {
  const [tab, setTab] = useState<'health' | 'logs' | 'webhooks'>('health');
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'health', label: 'System health' }, { value: 'logs', label: 'Logs' }, { value: 'webhooks', label: 'Payment webhooks' }]} />
      {tab === 'health' ? <Health onOpenLogs={() => setTab('logs')} /> : null}
      {tab === 'logs' ? <Logs /> : null}
      {tab === 'webhooks' ? <Webhooks /> : null}
    </>
  );
}

/* ---------- health ---------- */

type Check = { lastSuccess: string | null; lastFailure: string | null; lastFailureError: string | null };
type Health = {
  application: { ok: boolean; uptimeSeconds: number; environment: string; node: string };
  database: { ok: boolean; message: string };
  configured: { smtp: boolean; stripe: boolean; stripeMode: string | null; stripeWebhook: boolean; paypal: boolean; paypalEnvironment: string; google: boolean; mapsProvider: string };
  checks: Record<string, Check>;
  counts: Record<string, number>;
  lastWebhook: { provider: string; at: string } | null;
  recentCritical: { id: number; createdAt: string; module: string; operation: string; message: string; errorMessage: string | null }[];
};

const INTEGRATIONS: { key: string; label: string; conf: (h: Health) => string | null }[] = [
  { key: 'database', label: 'Database', conf: () => 'PostgreSQL' },
  { key: 'smtp', label: 'Email (SMTP)', conf: (h) => (h.configured.smtp ? 'Configured' : null) },
  { key: 'stripe', label: 'Stripe', conf: (h) => (h.configured.stripe ? `${h.configured.stripeMode} mode${h.configured.stripeWebhook ? ', webhook secret saved' : ', no webhook secret'}` : null) },
  { key: 'paypal', label: 'PayPal', conf: (h) => (h.configured.paypal ? h.configured.paypalEnvironment : null) },
  { key: 'google', label: 'Google Maps APIs', conf: (h) => (h.configured.google ? 'Key saved' : h.configured.mapsProvider === 'osm' ? 'Using OpenStreetMap' : null) },
];

/** Healthy only when the last real test passed and nothing failed after it. A saved key alone is "untested". */
function verdict(c: Check | undefined, configured: string | null) {
  if (!configured) return { tone: 'draft', label: 'Not configured' };
  if (!c?.lastSuccess && !c?.lastFailure) return { tone: 'pending', label: 'Not tested yet' };
  if (c.lastFailure && (!c.lastSuccess || c.lastFailure > c.lastSuccess)) return { tone: 'failed', label: 'Failing' };
  return { tone: 'succeeded', label: 'Healthy' };
}

function Health({ onOpenLogs }: { onOpenLogs: () => void }) {
  const { data, error, loading, reload } = useApi<Health>('/monitoring/health');
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string; durationMs: number }>>({});
  const { run, busy } = useAction();
  const test = (key: string) => run(async () => {
    const r = await api<{ ok: boolean; message: string; durationMs: number }>(`/monitoring/health/test/${key}`, { method: 'POST' });
    setResults((p) => ({ ...p, [key]: r }));
    reload();
  });
  const testAll = () => run(async () => {
    for (const i of INTEGRATIONS) {
      const r = await api<{ ok: boolean; message: string; durationMs: number }>(`/monitoring/health/test/${i.key}`, { method: 'POST' }).catch((e) => ({ ok: false, message: (e as Error).message, durationMs: 0 }));
      setResults((p) => ({ ...p, [i.key]: r }));
    }
    reload();
  });
  if (loading && !data) return <Loading />;
  if (!data) return <ErrorBox error={error} retry={reload} />;
  const c = data.counts;
  return (
    <>
      <div className="grid g-4">
        <Stat icon={FiActivity} label="Application" value={data.application.ok ? 'Running' : 'Down'} delta={`${data.application.environment} · up ${Math.round(data.application.uptimeSeconds / 60)} min`} feature />
        <Stat icon={FiDatabase} label="Database" value={data.database.ok ? 'Connected' : 'Error'} delta={data.database.message} trend={data.database.ok ? 'up' : 'down'} />
        <Stat icon={FiMail} label="Failed emails (7 days)" value={String(c.failedEmails7d)} delta={`${c.sentEmails24h} sent in 24h · ${c.queuedEmails} queued`} trend={c.failedEmails7d ? 'down' : undefined} />
        <Stat icon={FiXCircle} label="Failed payments (7 days)" value={String(c.failedPayments7d)} delta={`${c.pendingPayments} pending`} trend={c.failedPayments7d ? 'down' : undefined} />
        <Stat icon={FiZap} label="Webhook failures" value={String(c.failedWebhooks)} delta={`${c.webhooks24h} received in 24h${data.lastWebhook ? ` · last ${fmtDateTime(data.lastWebhook.at)}` : ''}`} trend={c.failedWebhooks ? 'down' : undefined} />
        <Stat icon={FiAlertOctagon} label="Failed Google API calls (24h)" value={String(c.failedApiRequests24h)} trend={c.failedApiRequests24h ? 'down' : undefined} />
        <Stat icon={FiRefreshCw} label="Background job failures (24h)" value={String(c.failedJobs24h)} trend={c.failedJobs24h ? 'down' : undefined} />
        <Stat icon={FiAlertOctagon} label="Critical errors (open)" value={String(data.recentCritical.length)} trend={data.recentCritical.length ? 'down' : undefined} />
      </div>
      <Panel title="Integrations" hint="An integration is only shown as healthy after a real connection test passes. Saved credentials alone are not enough."
        action={<button className="btn gold sm" disabled={busy} onClick={testAll}>{busy ? 'Testing…' : 'Test all'}</button>}>
        <div className="table-wrap"><table>
          <thead><tr><th>Integration</th><th>Configuration</th><th>Status</th><th>Last successful check</th><th>Last failure</th><th /></tr></thead>
          <tbody>{INTEGRATIONS.map((i) => {
            const v = verdict(data.checks[i.key], i.conf(data));
            const r = results[i.key];
            return (
              <tr key={i.key}>
                <td className="strong">{i.label}</td>
                <td>{i.conf(data) ?? <span className="muted">Not set up</span>}</td>
                <td><Badge status={v.tone} label={v.label} />{r ? <div className="cell-sub">{r.ok ? '✓' : '✗'} {r.message} ({r.durationMs} ms)</div> : null}</td>
                <td>{data.checks[i.key]?.lastSuccess ? fmtDateTime(data.checks[i.key].lastSuccess!) : '—'}</td>
                <td>{data.checks[i.key]?.lastFailure ? <>{fmtDateTime(data.checks[i.key].lastFailure!)}<div className="cell-sub">{data.checks[i.key].lastFailureError}</div></> : '—'}</td>
                <td className="num"><button className="btn sm" disabled={busy} onClick={() => test(i.key)}>Test now</button></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </Panel>
      <Panel title="Recent critical errors" action={<button className="btn sm" onClick={onOpenLogs}>Open logs</button>}>
        {!data.recentCritical.length ? <Empty icon={FiCheckCircle} title="No critical errors">Nothing needs urgent attention.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>When</th><th>Module</th><th>Operation</th><th>Message</th></tr></thead>
            <tbody>{data.recentCritical.map((r) => (
              <tr key={r.id}><td>{fmtDateTime(r.createdAt)}</td><td>{r.module}</td><td>{r.operation}</td><td>{r.message}<div className="cell-sub">{r.errorMessage}</div></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
    </>
  );
}

/* ---------- logs ---------- */

function Logs() {
  const [category, setCategory] = useState('all');
  const [f, setF] = useState({ q: '', level: '', minLevel: '', module: '', operation: '', status: '', errorType: '', from: '', to: '', bookingRef: '', transactionId: '', recipient: '', provider: '', correlationId: '', archived: 'false' });
  const [more, setMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const dq = useDebounced(f);
  const query = { ...dq, category };
  const { data, error, loading, reload } = useApi<{ items: LogRow[]; total: number }>('/monitoring/logs' + qs({ ...query, limit: 50, offset }));
  const { data: facets } = useApi<{ modules: string[]; operations: { module: string; operation: string }[]; errors24h: Record<string, number> }>('/monitoring/facets');
  const { run, busy, error: actError } = useAction();
  const set = (k: keyof typeof f) => (v: string) => { setF((p) => ({ ...p, [k]: v })); setOffset(0); };
  const ops = [...new Set((facets?.operations ?? []).filter((o) => !f.module || o.module === f.module).map((o) => o.operation))];

  return (
    <Panel title="System logs" hint="Every module records what it did and why it failed. Payments, emails and webhooks that failed can be retried from the entry."
      action={<div className="row">
        <button className="btn sm" disabled={busy} onClick={() => run(() => downloadAuthed('/monitoring/logs/export' + qs(query), 'system-logs.csv'), 'Export ready')}><FiDownload /> Export CSV</button>
        <button className="btn sm" disabled={busy} onClick={reload}><FiRefreshCw /> Refresh</button>
      </div>}>
      <div className="tabs" role="tablist" style={{ flexWrap: 'wrap', marginBottom: 14 }}>
        {CATEGORY_TABS.map((t) => (
          <button key={t.value} role="tab" aria-selected={category === t.value} className={category === t.value ? 'active' : ''} onClick={() => { setCategory(t.value); setOffset(0); }}>{t.label}</button>
        ))}
      </div>
      <div className="filters">
        <TextField label="Search" value={f.q} onChange={set('q')} placeholder="Message, error, operation, code" />
        <SelectField label="Severity" value={f.minLevel ? 'min:' + f.minLevel : f.level} onChange={(v) => { setF((p) => ({ ...p, level: v.startsWith('min:') ? '' : v, minLevel: v.startsWith('min:') ? v.slice(4) : '' })); setOffset(0); }}
          options={[{ value: '', label: 'All' }, { value: 'min:WARNING', label: 'Warnings and errors' }, { value: 'min:ERROR', label: 'Errors only' }, ...['DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'].map((l) => ({ value: l, label: l }))]} />
        <SelectField label="Module" value={f.module} onChange={(v) => { setF((p) => ({ ...p, module: v, operation: '' })); setOffset(0); }} options={[{ value: '', label: 'All' }, ...(facets?.modules ?? []).map((m) => ({ value: m, label: m + (facets?.errors24h[m] ? ` (${facets.errors24h[m]} errors 24h)` : '') }))]} />
        <SelectField label="Function / operation" value={f.operation} onChange={set('operation')} options={[{ value: '', label: 'All' }, ...ops.map((o) => ({ value: o, label: o }))]} />
        <TextField label="From" type="date" value={f.from} onChange={set('from')} />
        <TextField label="To" type="date" value={f.to} onChange={set('to')} />
        <button className="btn sm" style={{ height: 40 }} onClick={() => setMore((m) => !m)}><FiSearch /> {more ? 'Fewer filters' : 'More filters'}</button>
      </div>
      {more ? (
        <div className="filters">
          <SelectField label="Status" value={f.status} onChange={set('status')} options={[{ value: '', label: 'All' }, ...['success', 'failed', 'rejected', 'processed', 'ignored', 'duplicate', 'retried', 'skipped', 'created'].map((s) => ({ value: s, label: s }))]} />
          <SelectField label="Error type" value={f.errorType} onChange={set('errorType')} options={[{ value: '', label: 'All' }, { value: 'temporary', label: 'Temporary (worth retrying)' }, { value: 'permanent', label: 'Permanent' }]} />
          <TextField label="Booking ref" value={f.bookingRef} onChange={set('bookingRef')} placeholder="SLX-50001" />
          <TextField label="Transaction ID" value={f.transactionId} onChange={set('transactionId')} placeholder="pi_…, cs_…, PayPal id" />
          <TextField label="Email recipient" value={f.recipient} onChange={set('recipient')} />
          <SelectField label="Provider" value={f.provider} onChange={set('provider')} options={[{ value: '', label: 'All' }, ...['stripe', 'paypal', 'google', 'smtp', 'manual'].map((s) => ({ value: s, label: s }))]} />
          <TextField label="Request / correlation ID" value={f.correlationId} onChange={set('correlationId')} />
          <SelectField label="Archived" value={f.archived} onChange={set('archived')} options={[{ value: 'false', label: 'Hide archived' }, { value: 'true', label: 'Archived only' }, { value: 'all', label: 'Show all' }]} />
        </div>
      ) : null}
      <ErrorBox error={error} retry={reload} /><ErrorBox error={actError} />
      {loading && !data ? <Loading /> : null}
      {data && !data.items.length ? <Empty icon={FiCheckCircle} title="No log entries match">Try a wider date range or another tab.</Empty> : null}
      {data?.items.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Time</th><th>Severity</th><th>Module · operation</th><th>Message</th><th>Reference</th><th className="num">Duration</th></tr></thead>
          <tbody>{data.items.map((r) => (
            <tr key={r.id} onClick={() => setOpen(r.id)} style={{ cursor: 'pointer' }}>
              <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(r.createdAt)}</td>
              <td><LevelBadge level={r.level} /></td>
              <td><span className="strong">{r.module}</span><div className="cell-sub">{r.operation}{r.status ? ` · ${r.status}` : ''}</div></td>
              <td>{r.message}{r.errorMessage ? <div className="cell-sub" style={{ color: 'var(--bad)' }}>{r.errorCode ? `[${r.errorCode}] ` : ''}{r.errorMessage.slice(0, 160)}</div> : null}</td>
              <td className="cell-sub">{[r.bookingRef, r.transactionId, r.recipient].filter(Boolean).join(' · ') || '—'}</td>
              <td className="num">{r.durationMs != null ? `${r.durationMs} ms` : ''}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : null}
      {data ? <Pager total={data.total} limit={50} offset={offset} onChange={setOffset} /> : null}
      <RetentionTools onDone={reload} />
      {open != null ? <LogDetail id={open} onClose={() => setOpen(null)} onChanged={reload} /> : null}
    </Panel>
  );
}

function RetentionTools({ onDone }: { onDone: () => void }) {
  const [days, setDays] = useState('90');
  const { run, busy, error } = useAction();
  const toast = useToast();
  return (
    <div style={{ marginTop: 22, borderTop: '1px solid var(--line)', paddingTop: 16 }}>
      <div className="strong" style={{ marginBottom: 8 }}>Archive and retention</div>
      <div className="muted small" style={{ marginBottom: 10 }}>Archived entries are hidden but kept. Entries older than the retention period (Settings › Logs) are deleted automatically. Purging is owner-only and recorded in the audit log.</div>
      <div className="row wrap" style={{ alignItems: 'end' }}>
        <TextField label="Older than (days)" type="number" value={days} onChange={setDays} />
        <button className="btn sm" disabled={busy} onClick={() => run(async () => { const r = await api<{ archived: number }>('/monitoring/logs/archive', { body: { olderThanDays: Number(days) } }); toast(`${r.archived} entries archived`); onDone(); })}><FiArchive /> Archive</button>
        <button className="btn sm danger" disabled={busy || Number(days) < 7} onClick={() => run(async () => { if (!confirm(`Permanently delete log entries older than ${days} days?`)) return; const r = await api<{ removed: number }>('/monitoring/logs/purge', { body: { olderThanDays: Number(days) } }); toast(`${r.removed} entries deleted`); onDone(); })}>Purge</button>
      </div>
      <ErrorBox error={error} />
    </div>
  );
}

type LogDetailT = LogRow & {
  metadata: Record<string, unknown>; staff: string | null; retryable: boolean; related: LogRow[];
  booking: { id: string; ref: string; status: string } | null; payment: { id: string; bookingId: string; amountPence: number; status: string; source: string } | null;
};

export function LogDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged?: () => void }) {
  const { data, error, loading, reload } = useApi<LogDetailT>(`/monitoring/logs/${id}`);
  const { run, busy, error: actError } = useAction();
  const [result, setResult] = useState<string | null>(null);
  const retry = () => run(async () => {
    const r = await api<Record<string, unknown>>(`/monitoring/logs/${id}/retry`, { method: 'POST' });
    setResult(r.ok === false ? `Retried, still not successful: ${String(r.error ?? r.status)}` : 'Retried successfully.');
    reload();
    onChanged?.();
  });
  const L = (k: string, v: unknown) => (v == null || v === '' ? null : <><dt>{k}</dt><dd style={{ wordBreak: 'break-word' }}>{String(v)}</dd></>);
  return (
    <Drawer title={`Log entry #${id}`} onClose={onClose}
      footer={data?.retryable ? <button className="btn gold" disabled={busy} onClick={retry}><FiRefreshCw /> {busy ? 'Retrying…' : `Retry ${data.retryKind === 'email' ? 'email' : 'webhook processing'}`}</button> : undefined}>
      <ErrorBox error={error} /><ErrorBox error={actError} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <div className="row wrap" style={{ marginBottom: 12 }}><LevelBadge level={data.level} />{data.errorType ? <Badge status={data.errorType === 'temporary' ? 'pending' : 'failed'} label={data.errorType === 'temporary' ? 'Temporary: may succeed on retry' : 'Permanent: needs a fix'} /> : null}{data.archived ? <Badge status="archived" /> : null}</div>
          <p className="strong">{data.message}</p>
          {data.errorMessage ? <div className="error-box" style={{ margin: '10px 0' }}>{data.errorCode ? `[${data.errorCode}] ` : ''}{data.errorMessage}</div> : null}
          {result ? <div className="note" style={{ margin: '10px 0' }}>{result}</div> : null}
          <dl className="kv">
            {L('Time', fmtDateTime(data.createdAt))}{L('Module', data.module)}{L('Operation', data.operation)}{L('Status', data.status)}
            {L('Booking', data.bookingRef)}{L('Transaction', data.transactionId)}{L('Recipient', data.recipient)}{L('Provider', data.provider)}
            {L('Customer', data.customerId)}{L('Staff', data.staff)}{L('Duration', data.durationMs != null ? `${data.durationMs} ms` : null)}{L('Environment', data.environment)}
            {L('Correlation ID', data.correlationId)}{L('Retry', data.retryKind ? `${data.retryKind} ${data.retryRef}` : null)}
          </dl>
          <div className="row wrap" style={{ marginTop: 12 }}>
            {data.booking ? <button className="btn sm" onClick={() => go('bookings/' + data.booking!.id)}>Open booking {data.booking.ref}</button> : null}
            {data.payment ? <button className="btn sm" onClick={() => go('bookings/' + data.payment!.bookingId)}>Payment: {data.payment.status} ({data.payment.source})</button> : null}
          </div>
          {Object.keys(data.metadata ?? {}).length ? (<><h4 style={{ marginTop: 18 }}>Details</h4><pre className="code-block">{JSON.stringify(data.metadata, null, 2)}</pre></>) : null}
          {data.related.length ? (
            <>
              <h4 style={{ marginTop: 18 }}>Same request ({data.related.length})</h4>
              {data.related.map((r) => <div key={r.id} className="cell-sub" style={{ marginBottom: 6 }}><LevelBadge level={r.level} /> {r.module} · {r.operation}: {r.message}</div>)}
            </>
          ) : null}
        </>
      ) : null}
    </Drawer>
  );
}

/* ---------- webhooks ---------- */

type Wh = { provider: string; eventId: string; type: string; status: string; attempts: number; error: string | null; transactionId: string | null; receivedAt: string; processedAt: string | null };

function Webhooks() {
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const dq = useDebounced(q);
  const { data, error, loading, reload } = useApi<{ items: Wh[]; total: number; stats: Record<string, number> }>('/monitoring/webhooks' + qs({ provider, status, q: dq, limit: 50, offset }));
  const { run, busy, error: actError } = useAction();
  const retry = (w: Wh) => run(async () => { await api(`/monitoring/webhooks/${w.provider}/${encodeURIComponent(w.eventId)}/retry`, { method: 'POST' }); reload(); }, 'Event processed again');
  return (
    <Panel title="Payment webhooks" hint="Events from Stripe and PayPal. Each is verified, processed once, and a failure is kept here with its error. Retry fetches the event again from the provider, so only genuine events are reprocessed and no payment is ever created twice.">
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {['processed', 'ignored', 'failed', 'processing'].map((s) => <Badge key={s} status={s === 'processed' ? 'succeeded' : s === 'failed' ? 'failed' : s === 'processing' ? 'pending' : 'draft'} label={`${s}: ${data?.stats[s] ?? 0}`} />)}
      </div>
      <div className="filters">
        <TextField label="Search" value={q} onChange={(v) => { setQ(v); setOffset(0); }} placeholder="Event id, type, transaction" />
        <SelectField label="Provider" value={provider} onChange={(v) => { setProvider(v); setOffset(0); }} options={[{ value: '', label: 'All' }, { value: 'stripe', label: 'Stripe' }, { value: 'paypal', label: 'PayPal' }]} />
        <SelectField label="Status" value={status} onChange={(v) => { setStatus(v); setOffset(0); }} options={[{ value: '', label: 'All' }, ...['processed', 'ignored', 'failed', 'processing'].map((s) => ({ value: s, label: s }))]} />
      </div>
      <ErrorBox error={error} retry={reload} /><ErrorBox error={actError} />
      {loading && !data ? <Loading /> : null}
      {data && !data.items.length ? <Empty icon={FiZap} title="No webhook events yet">Events appear here once Stripe or PayPal sends them.</Empty> : null}
      {data?.items.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Received</th><th>Provider</th><th>Event</th><th>Status</th><th>Transaction</th><th>Attempts</th><th /></tr></thead>
          <tbody>{data.items.map((w) => (
            <tr key={w.provider + w.eventId}>
              <td>{fmtDateTime(w.receivedAt)}</td>
              <td>{w.provider}</td>
              <td>{w.type}<div className="cell-sub">{w.eventId}</div></td>
              <td><Badge status={w.status === 'processed' ? 'succeeded' : w.status === 'failed' ? 'failed' : w.status === 'processing' ? 'pending' : 'draft'} label={w.status} />{w.error ? <div className="cell-sub" style={{ color: 'var(--bad)' }}>{w.error}</div> : null}</td>
              <td className="cell-sub">{w.transactionId ?? '—'}</td>
              <td>{w.attempts}</td>
              <td className="num">{w.status === 'failed' ? <button className="btn sm" disabled={busy} onClick={() => retry(w)}><FiRefreshCw /> Retry</button> : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : null}
      {data ? <Pager total={data.total} limit={50} offset={offset} onChange={setOffset} /> : null}
    </Panel>
  );
}
