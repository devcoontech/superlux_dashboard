import { useState } from 'react';
import { FiMail, FiRefreshCw } from 'react-icons/fi';
import { api, qs, useApi } from '../../lib/api';
import { SelectField, TextField, ToggleField } from '../../components/forms';
import { useAction, useDebounced } from '../../lib/hooks';
import { Pager } from '../../components/Pager';
import { ErrorBox, Loading } from '../../components/feedback';
import { Badge, Drawer, Empty, Panel, Tabs } from '../../components/ui';
import { fmtDateTime, humanize } from '../../lib/format';
import { go } from '../../lib/nav';
import { LevelBadge, type LogRow } from '../monitoring/Monitoring';
import { EMAIL_RE } from '../settings/settingsShared';

/*
 * Emails: the delivery log (every email the system generated, its status and SMTP answer) and the template editor.
 * "Sent" means the SMTP server accepted the message; it is never shown as "delivered" without a provider event.
 */

export default function Emails() {
  const [tab, setTab] = useState<'log' | 'templates'>('log');
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'log', label: 'Delivery log' }, { value: 'templates', label: 'Templates' }]} />
      {tab === 'log' ? <EmailLog /> : <Templates />}
    </>
  );
}

type Row = {
  id: string; template: string; module: string; audience: string; to: string | null; from: string | null; subject: string | null; status: string; attempts: number;
  error: string | null; createdAt: string; sentAt: string | null; bookingRef: string | null; bookingId: string | null; canRetry: boolean;
};
const STATUS_TONE: Record<string, string> = { sent: 'succeeded', delivered: 'succeeded', pending: 'pending', sending: 'pending', failed: 'failed', bounced: 'failed', skipped: 'draft' };
const statusLabel = (s: string) => (s === 'pending' ? 'Queued' : s === 'sending' ? 'Processing' : s === 'sent' ? 'Sent (accepted by SMTP)' : humanize(s));

function EmailLog() {
  const [f, setF] = useState({ q: '', status: '', module: '', recipient: '', bookingRef: '', from: '', to: '', failedOnly: '' });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(f);
  const { data, error, loading, reload } = useApi<{ items: Row[]; total: number; stats30d: Record<string, number> }>('/emails/logs' + qs({ ...dq, limit: 50, offset }));
  const { run, busy, error: actError } = useAction();
  const set = (k: keyof typeof f) => (v: string) => { setF((p) => ({ ...p, [k]: v })); setOffset(0); };
  const retry = (id: string) => run(async () => {
    const r = await api<{ ok: boolean; status: string; error: string | null }>(`/emails/logs/${id}/retry`, { method: 'POST' });
    reload();
    if (!r.ok) throw new Error(`Retried, but the email was not sent: ${r.error ?? r.status}`);
  }, 'Email sent');
  return (
    <Panel title="Email delivery log" hint="Every email the system generated: booking emails, receipts, feedback, test messages and sign-in codes."
      action={<button className="btn sm" onClick={reload}><FiRefreshCw /> Refresh</button>}>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <span className="muted small">Last 30 days:</span>
        {Object.entries(data?.stats30d ?? {}).map(([k, n]) => <Badge key={k} status={STATUS_TONE[k] ?? 'draft'} label={`${statusLabel(k)}: ${n}`} />)}
      </div>
      <div className="filters">
        <TextField label="Search" value={f.q} onChange={set('q')} placeholder="Subject, error, address, template" />
        <SelectField label="Status" value={f.status} onChange={set('status')} options={[{ value: '', label: 'All' }, ...['pending', 'sending', 'sent', 'delivered', 'failed', 'bounced', 'skipped'].map((s) => ({ value: s, label: statusLabel(s) }))]} />
        <SelectField label="Module" value={f.module} onChange={set('module')} options={[{ value: '', label: 'All' }, ...['booking', 'feedback', 'auth', 'smtp', 'chatbot', 'system'].map((s) => ({ value: s, label: humanize(s) }))]} />
        <TextField label="Recipient" value={f.recipient} onChange={set('recipient')} />
        <TextField label="Booking ref" value={f.bookingRef} onChange={set('bookingRef')} />
        <TextField label="From" type="date" value={f.from} onChange={set('from')} />
        <TextField label="To" type="date" value={f.to} onChange={set('to')} />
        <SelectField label="Show" value={f.failedOnly} onChange={set('failedOnly')} options={[{ value: '', label: 'All emails' }, { value: 'true', label: 'Failed only' }]} />
      </div>
      <ErrorBox error={error} retry={reload} /><ErrorBox error={actError} />
      {loading && !data ? <Loading /> : null}
      {data && !data.items.length ? <Empty icon={FiMail} title="No emails match" /> : null}
      {data?.items.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Created</th><th>Template</th><th>Recipient</th><th>Subject</th><th>Status</th><th>Booking</th><th /></tr></thead>
          <tbody>{data.items.map((e) => (
            <tr key={e.id}>
              <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(e.createdAt)}</td>
              <td>{humanize(e.template)}<div className="cell-sub">{e.module} · {e.audience}</div></td>
              <td>{e.to ?? <span className="muted">—</span>}</td>
              <td>{e.subject ?? <span className="muted">—</span>}</td>
              <td><Badge status={STATUS_TONE[e.status] ?? 'draft'} label={statusLabel(e.status)} />{e.error ? <div className="cell-sub" style={{ color: e.status === 'failed' ? 'var(--bad)' : undefined }}>{e.error}</div> : null}{e.attempts > 1 ? <div className="cell-sub">{e.attempts} attempts</div> : null}</td>
              <td>{e.bookingRef ? <button className="link-btn" onClick={() => go('bookings/' + e.bookingId)}>{e.bookingRef}</button> : '—'}</td>
              <td className="num"><div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn sm" onClick={() => setOpen(e.id)}>Details</button>
                {e.canRetry ? <button className="btn sm" disabled={busy} onClick={() => retry(e.id)}>Retry</button> : null}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : null}
      {data ? <Pager total={data.total} limit={50} offset={offset} onChange={setOffset} /> : null}
      {open ? <EmailDetail id={open} onClose={() => setOpen(null)} onRetry={() => { retry(open); }} busy={busy} /> : null}
    </Panel>
  );
}

function EmailDetail({ id, onClose, onRetry, busy }: { id: string; onClose: () => void; onRetry: () => void; busy: boolean }) {
  const { data, error, loading } = useApi<Row & { smtpResponse: string | null; messageId: string | null; nextAttemptAt: string; customerName: string | null; logs: LogRow[] }>(`/emails/logs/${id}`);
  const L = (k: string, v: unknown) => (v == null || v === '' ? null : <><dt>{k}</dt><dd style={{ wordBreak: 'break-word' }}>{String(v)}</dd></>);
  return (
    <Drawer title="Email details" onClose={onClose} footer={data?.canRetry ? <button className="btn gold" disabled={busy} onClick={onRetry}>Retry sending</button> : undefined}>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <dl className="kv">
            {L('Email ID', data.id)}{L('Template', humanize(data.template))}{L('Module', data.module)}{L('Recipient', data.to)}{L('Customer', data.customerName)}
            {L('Sender', data.from)}{L('Subject', data.subject)}{L('Status', statusLabel(data.status))}{L('Attempts', data.attempts)}
            {L('Created', fmtDateTime(data.createdAt))}{L('Sent', data.sentAt ? fmtDateTime(data.sentAt) : null)}
            {L('Next attempt', ['pending'].includes(data.status) ? fmtDateTime(data.nextAttemptAt) : null)}
            {L('SMTP response', data.smtpResponse)}{L('Message ID', data.messageId)}{L('Booking', data.bookingRef)}
          </dl>
          {data.error ? <div className="error-box" style={{ marginTop: 12 }}>{data.error}</div> : null}
          {data.status === 'sent' ? <div className="note" style={{ marginTop: 12 }}>The SMTP server accepted this message. Delivery to the inbox is confirmed only when the provider reports it.</div> : null}
          {data.logs.length ? <><h4 style={{ marginTop: 18 }}>Log entries</h4>{data.logs.map((l) => <div key={l.id} className="cell-sub" style={{ marginBottom: 6 }}><LevelBadge level={l.level} /> {fmtDateTime(l.createdAt)} · {l.message}{l.errorMessage ? `: ${l.errorMessage}` : ''}</div>)}</> : null}
        </>
      ) : null}
    </Drawer>
  );
}

/* ---------- templates ---------- */

type Tpl = { kind: string; recipient: 'customer' | 'owner'; label: string; enabled: boolean; subject: string | null; intro: string | null; updatedAt: string | null; variables: string[] };

function Templates() {
  const { data, error, loading, reload } = useApi<{ items: Tpl[] }>('/emails/templates');
  const [edit, setEdit] = useState<Tpl | null>(null);
  const { run, busy } = useAction();
  const toggle = (t: Tpl) => run(async () => { await api(`/emails/templates/${t.kind}/${t.recipient}`, { method: 'PUT', body: { enabled: !t.enabled, subject: t.subject, intro: t.intro } }); reload(); }, t.enabled ? 'Email switched off' : 'Email switched on');
  return (
    <Panel title="Email templates" hint="Every message uses the branded Superluxe layout with the booking details filled in automatically. Change a subject or the opening text, preview it with a real booking, or switch a notification off.">
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : null}
      {data ? (['customer', 'owner'] as const).map((who) => (
        <div key={who} style={{ marginBottom: 20 }}>
          <h3 style={{ margin: '6px 0 10px' }}>{who === 'customer' ? 'Customer emails' : 'Admin notifications'}</h3>
          <div className="table-wrap"><table>
            <thead><tr><th>Email</th><th>Subject</th><th>Sent</th><th /></tr></thead>
            <tbody>{data.items.filter((t) => t.recipient === who).map((t) => (
              <tr key={t.kind + t.recipient}>
                <td className="strong">{t.label}<div className="cell-sub">{t.kind}</div></td>
                <td>{t.subject ? <>{t.subject} <Badge status="in_progress" label="Custom" /></> : <span className="muted">Standard wording</span>}</td>
                <td><button className="link-btn" disabled={busy} onClick={() => toggle(t)}><Badge status={t.enabled ? 'active' : 'inactive'} label={t.enabled ? 'On' : 'Off'} /></button></td>
                <td className="num"><button className="btn sm" onClick={() => setEdit(t)}>Edit & preview</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      )) : null}
      {edit ? <TemplateEditor t={edit} onClose={() => setEdit(null)} onSaved={() => { reload(); }} /> : null}
    </Panel>
  );
}

function TemplateEditor({ t, onClose, onSaved }: { t: Tpl; onClose: () => void; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(t.enabled);
  const [subject, setSubject] = useState(t.subject ?? '');
  const [intro, setIntro] = useState(t.intro ?? '');
  const [to, setTo] = useState('');
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const { run, busy, error } = useAction();
  const body = { subject: subject.trim() || null, intro: intro.trim() || null };
  const doPreview = () => run(async () => setPreview(await api(`/emails/templates/${t.kind}/${t.recipient}/preview`, { body })));
  const save = () => run(async () => { await api(`/emails/templates/${t.kind}/${t.recipient}`, { method: 'PUT', body: { enabled, ...body } }); onSaved(); }, 'Template saved');
  const test = () => run(async () => { await api(`/emails/templates/${t.kind}/${t.recipient}/test`, { body: { to, ...body } }); }, `Test email sent to ${to}`);
  return (
    <Drawer title={t.label} onClose={onClose} footer={<div className="row"><button className="btn" disabled={busy} onClick={doPreview}>Preview</button><button className="btn gold" disabled={busy} onClick={save}>Save</button></div>}>
      <ToggleField label="Send this email" hint="Off: the email is not sent; it is recorded as skipped in the delivery log." checked={enabled} onChange={setEnabled} onText="On" offText="Off" />
      <TextField label="Subject" value={subject} onChange={setSubject} placeholder="Leave blank for the standard subject" />
      <TextField label="Opening text" value={intro} onChange={setIntro} multiline placeholder="Leave blank for the standard wording. A blank line starts a new paragraph." />
      <div className="muted small" style={{ margin: '6px 0 12px' }}>
        Variables: {t.variables.map((v) => <code key={v} style={{ marginRight: 6 }}>{`{{${v}}}`}</code>)}
        <div>The booking details, payment summary and buttons below the opening text are always included and kept up to date automatically.</div>
      </div>
      <div className="row wrap" style={{ alignItems: 'end' }}>
        <div style={{ flex: 1, minWidth: 200 }}><TextField label="Send a test to" type="email" value={to} onChange={setTo} /></div>
        <button className="btn" disabled={busy || !EMAIL_RE.test(to)} onClick={test}>Send test</button>
      </div>
      <ErrorBox error={error} />
      {preview ? <><div className="strong" style={{ margin: '14px 0 8px' }}>Subject: {preview.subject}</div><iframe className="email-preview" title="Email preview" sandbox="" srcDoc={preview.html} /></> : null}
    </Drawer>
  );
}
