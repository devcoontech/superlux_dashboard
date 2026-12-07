import { Fragment, useEffect, useState } from 'react';
import { FiDownload, FiMessageCircle, FiStar, FiCheckCircle, FiUsers, FiTruck } from 'react-icons/fi';
import { api, downloadAuthed, fetchBlobUrl, qs, useApi } from '../../lib/api';
import { SelectField, TextField, ToggleField } from '../../components/forms';
import { useAction, useDebounced } from '../../lib/hooks';
import { Pager } from '../../components/Pager';
import { ErrorBox, Loading } from '../../components/feedback';
import { Badge, Drawer, Empty, Panel, Stat, Tabs } from '../../components/ui';
import { ColumnChart, HBars } from '../../components/charts';
import { fmtDate, fmtDateTime, humanize } from '../../lib/format';
import { go } from '../../lib/nav';
import { useAuth } from '../auth/auth';

/** Customer feedback: review, approve and publish, reply, notes, export, and the analytics. */

export function Stars({ n }: { n: number | null | undefined }) {
  if (!n) return <span className="muted">—</span>;
  return <span className="stars" aria-label={`${n} out of 5`}>{'★'.repeat(n)}<span className="off">{'★'.repeat(5 - n)}</span></span>;
}

type F = {
  id: string; createdAt: string; name: string; email: string; bookingRef: string | null; orderId: string | null; vehicleId: string | null; vehicleName: string | null;
  verified: boolean; source: string; ratingOverall: number; ratingChauffeur: number | null; ratingVehicle: number | null; ratingPunctuality: number | null;
  ratingBooking: number | null; ratingCommunication: number | null; ratingValue: number | null; chauffeurFeedback: string | null; comments: string | null;
  hasAttachment: boolean; publishConsent: boolean; status: string; published: boolean; featured: boolean; publicName: string | null; reply: string | null;
  repliedAt: string | null; internalNotes: string | null;
};

const CATEGORIES = [
  { value: 'overall', label: 'Overall experience' }, { value: 'chauffeur', label: 'Chauffeur professionalism' }, { value: 'vehicle', label: 'Vehicle condition & cleanliness' },
  { value: 'punctuality', label: 'Punctuality' }, { value: 'booking', label: 'Booking process' }, { value: 'communication', label: 'Communication' }, { value: 'value', label: 'Value for money' },
];

export default function Feedback({ openId }: { openId?: string }) {
  const [tab, setTab] = useState<'list' | 'analytics'>('list');
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'list', label: 'Feedback' }, { value: 'analytics', label: 'Analytics' }]} />
      {tab === 'list' ? <FeedbackList openId={openId} /> : <Analytics />}
    </>
  );
}

function FeedbackList({ openId }: { openId?: string }) {
  const [f, setF] = useState({ q: '', rating: '', maxRating: '', category: '', from: '', to: '', vehicleId: '', status: 'active', published: '', verified: '' });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const dq = useDebounced(f);
  const { data, error, loading, reload } = useApi<{ items: F[]; total: number }>('/feedback' + qs({ ...dq, limit: 25, offset }));
  const { data: vehicles } = useApi<{ items: { id: string; make: string; model: string }[] }>('/vehicles?limit=200');
  const { run, busy, error: actError } = useAction();
  const set = (k: keyof typeof f) => (v: string) => { setF((p) => ({ ...p, [k]: v })); setOffset(0); };
  return (
    <Panel title="Customer feedback" hint="Nothing appears on the website until you approve it and the customer agreed to publication."
      action={<button className="btn sm" disabled={busy} onClick={() => run(() => downloadAuthed('/feedback/export' + qs(dq), 'feedback.csv'), 'Export ready')}><FiDownload /> Export CSV</button>}>
      <div className="filters">
        <TextField label="Search" value={f.q} onChange={set('q')} placeholder="Name, email, booking ref, comment" />
        <SelectField label="Category" value={f.category} onChange={set('category')} options={[{ value: '', label: 'Overall' }, ...CATEGORIES.slice(1)]} />
        <SelectField label="Rating" value={f.rating || (f.maxRating ? 'max' + f.maxRating : '')} onChange={(v) => { setF((p) => ({ ...p, rating: v.startsWith('max') ? '' : v, maxRating: v.startsWith('max') ? v.slice(3) : '' })); setOffset(0); }}
          options={[{ value: '', label: 'Any' }, ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} stars` })), { value: 'max3', label: '3 stars or fewer' }]} />
        <SelectField label="Vehicle" value={f.vehicleId} onChange={set('vehicleId')} options={[{ value: '', label: 'All' }, ...(vehicles?.items ?? []).map((v) => ({ value: v.id, label: `${v.make} ${v.model}` }))]} />
        <SelectField label="Status" value={f.status} onChange={set('status')} options={[{ value: 'active', label: 'All but archived' }, { value: '', label: 'Everything' }, ...['pending', 'approved', 'rejected', 'archived'].map((s) => ({ value: s, label: humanize(s) }))]} />
        <SelectField label="Publication" value={f.published} onChange={set('published')} options={[{ value: '', label: 'All' }, { value: 'true', label: 'Published' }, { value: 'false', label: 'Not published' }]} />
        <SelectField label="Booking" value={f.verified} onChange={set('verified')} options={[{ value: '', label: 'All' }, { value: 'true', label: 'Verified booking' }, { value: 'false', label: 'Not verified' }]} />
        <TextField label="From" type="date" value={f.from} onChange={set('from')} />
        <TextField label="To" type="date" value={f.to} onChange={set('to')} />
      </div>
      <ErrorBox error={error} retry={reload} /><ErrorBox error={actError} />
      {loading && !data ? <Loading /> : null}
      {data && !data.items.length ? <Empty icon={FiMessageCircle} title="No feedback yet">Feedback from the website and from email links appears here.</Empty> : null}
      {data?.items.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Received</th><th>Customer</th><th>Rating</th><th>Comment</th><th>Vehicle</th><th>Status</th></tr></thead>
          <tbody>{data.items.map((x) => (
            <tr key={x.id} onClick={() => setOpen(x.id)} style={{ cursor: 'pointer' }}>
              <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(x.createdAt)}</td>
              <td className="strong">{x.name}<div className="cell-sub">{x.email}{x.bookingRef ? ` · ${x.bookingRef}` : ''} {x.verified ? <Badge status="succeeded" label="Verified" /> : null}</div></td>
              <td><Stars n={x.ratingOverall} /></td>
              <td style={{ maxWidth: 360 }}>{(x.comments ?? x.chauffeurFeedback ?? '').slice(0, 140) || <span className="muted">No comment</span>}</td>
              <td>{x.vehicleName ?? '—'}</td>
              <td><Badge status={x.status === 'approved' ? 'active' : x.status} />{x.published ? <Badge status="published" label={x.featured ? 'Featured' : 'Published'} /> : null}{x.reply ? <Badge status="in_progress" label="Replied" /> : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : null}
      {data ? <Pager total={data.total} limit={25} offset={offset} onChange={setOffset} /> : null}
      {open ? <FeedbackDetail id={open} onClose={() => { setOpen(null); if (openId) go('feedback'); }} onChanged={reload} /> : null}
    </Panel>
  );
}

function FeedbackDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { staff } = useAuth();
  const { data, error, loading, reload } = useApi<F & { booking: { id: string; ref: string } | null; repliedBy: string | null; emails: { id: string; kind: string; status: string; error: string | null; createdAt: string }[] }>(`/feedback/${id}`);
  const [notes, setNotes] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [notify, setNotify] = useState(true);
  const [photo, setPhoto] = useState<string | null>(null);
  const { run, busy, error: actError } = useAction();
  useEffect(() => {
    if (!data?.hasAttachment) return;
    let url = '';
    fetchBlobUrl(`/feedback/${id}/attachment`).then((u) => { url = u; setPhoto(u); }).catch(() => undefined);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [data?.hasAttachment, id]);
  const patch = (body: Record<string, unknown>, msg: string) => run(async () => { await api(`/feedback/${id}`, { method: 'PATCH', body }); reload(); onChanged(); }, msg);
  const sendReply = () => run(async () => {
    const r = await api<{ email: { status: string; error: string | null } | null }>(`/feedback/${id}/reply`, { body: { reply, notify } });
    setReply(''); reload(); onChanged();
    if (r.email && r.email.status !== 'sent') throw new Error(`Reply saved, but the email was not sent: ${r.email.error ?? r.email.status}. See Emails › Delivery log.`);
  }, 'Reply saved');
  const remove = () => run(async () => { if (!confirm('Permanently delete this feedback and its photo? This cannot be undone.')) return; await api(`/feedback/${id}`, { method: 'DELETE' }); onChanged(); onClose(); }, 'Feedback deleted');
  const rows: [string, number | null][] = data ? [['Overall', data.ratingOverall], ['Chauffeur', data.ratingChauffeur], ['Vehicle condition', data.ratingVehicle], ['Punctuality', data.ratingPunctuality], ['Booking process', data.ratingBooking], ['Communication', data.ratingCommunication], ['Value for money', data.ratingValue]] : [];
  return (
    <Drawer title={data ? `Feedback from ${data.name}` : 'Feedback'} onClose={onClose}>
      <ErrorBox error={error} /><ErrorBox error={actError} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <div className="row wrap" style={{ marginBottom: 12 }}>
            <Badge status={data.status === 'approved' ? 'active' : data.status} />{data.published ? <Badge status="published" /> : null}{data.featured ? <Badge status="in_progress" label="Featured" /> : null}
            {data.verified ? <Badge status="succeeded" label="Verified booking" /> : <Badge status="draft" label="Not verified" />}
            <Badge status="draft" label={data.publishConsent ? 'May be published' : 'Private: no consent to publish'} />
          </div>
          <dl className="kv">
            <dt>Received</dt><dd>{fmtDateTime(data.createdAt)} via {humanize(data.source)}</dd>
            <dt>Customer</dt><dd>{data.name} · <a href={`mailto:${data.email}`}>{data.email}</a></dd>
            <dt>Booking</dt><dd>{data.booking ? <button className="link-btn" onClick={() => go('bookings/' + data.booking!.id)}>{data.bookingRef}</button> : data.bookingRef ?? '—'}</dd>
            <dt>Vehicle</dt><dd>{data.vehicleName ?? '—'}</dd>
            {rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd><Stars n={v} /></dd></Fragment>)}
          </dl>
          {data.chauffeurFeedback ? <><h4>About the chauffeur</h4><p>{data.chauffeurFeedback}</p></> : null}
          {data.comments ? <><h4>Comments and suggestions</h4><p style={{ whiteSpace: 'pre-wrap' }}>{data.comments}</p></> : null}
          {photo ? <><h4>Photo</h4><img src={photo} alt="Customer photo" style={{ maxWidth: '100%', borderRadius: 12 }} /></> : null}

          <h4 style={{ marginTop: 18 }}>Moderation</h4>
          <div className="row wrap">
            {data.status !== 'approved' ? <button className="btn sm gold" disabled={busy} onClick={() => patch({ status: 'approved' }, 'Approved')}>Approve</button> : null}
            {data.status !== 'rejected' ? <button className="btn sm" disabled={busy} onClick={() => patch({ status: 'rejected' }, 'Rejected')}>Reject</button> : null}
            {data.status !== 'archived' ? <button className="btn sm" disabled={busy} onClick={() => patch({ status: 'archived' }, 'Archived')}>Archive</button> : <button className="btn sm" disabled={busy} onClick={() => patch({ status: 'pending' }, 'Restored')}>Restore</button>}
            {staff?.role === 'owner' ? <button className="btn sm danger" disabled={busy} onClick={remove}>Delete</button> : null}
          </div>
          <div style={{ marginTop: 12 }}>
            <ToggleField label="Published on the website" hint={!data.publishConsent ? 'The customer did not agree to publication.' : data.status !== 'approved' ? 'Approve it first.' : `Shown as "${data.publicName}" with the rating and comment. Email and booking reference are never shown.`}
              checked={data.published} onChange={(v) => (data.publishConsent && data.status === 'approved' ? patch({ published: v }, v ? 'Published' : 'Unpublished') : undefined)} onText="Published" offText="Hidden" />
            {data.published ? <ToggleField label="Featured review" hint="Featured reviews are shown first on the home page." checked={data.featured} onChange={(v) => patch({ featured: v }, v ? 'Featured' : 'No longer featured')} onText="Featured" offText="Normal" /> : null}
          </div>

          <h4 style={{ marginTop: 18 }}>Reply to the customer</h4>
          {data.reply ? <div className="note" style={{ marginBottom: 10 }}>{data.reply}<div className="muted small">{data.repliedBy} · {data.repliedAt ? fmtDateTime(data.repliedAt) : ''}</div></div> : null}
          <TextField label={data.reply ? 'Replace reply' : 'Reply'} value={reply} onChange={setReply} multiline />
          <label className="check"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /><span>Email the reply to {data.email}</span></label>
          <button className="btn gold sm" style={{ marginTop: 8 }} disabled={busy || reply.trim().length < 2} onClick={sendReply}>Save reply</button>

          <h4 style={{ marginTop: 18 }}>Internal notes</h4>
          <TextField label="Only staff see these" value={notes ?? data.internalNotes ?? ''} onChange={setNotes} multiline />
          <button className="btn sm" disabled={busy || notes == null} onClick={() => patch({ internalNotes: notes }, 'Notes saved').then(() => setNotes(null))}>Save notes</button>

          {data.emails.length ? <><h4 style={{ marginTop: 18 }}>Emails</h4>{data.emails.map((e) => <div key={e.id} className="cell-sub">{fmtDateTime(e.createdAt)} · {humanize(e.kind)} · {e.status}{e.error ? ` (${e.error})` : ''}</div>)}</> : null}
        </>
      ) : null}
    </Drawer>
  );
}

type An = {
  total: number; pending: number; published: number; verified: number; overall: number | null; chauffeur: number | null; vehicle: number | null; punctuality: number | null;
  booking: number | null; communication: number | null; value: number | null; distribution: { rating: number; n: number }[];
  trend: { month: string; n: number; average: number }[]; vehicles: { vehicle: string; n: number; overall: number; condition: number | null }[];
};

function Analytics() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, error, loading, reload } = useApi<An>('/feedback/analytics' + qs({ from, to }));
  const a = (v: number | null) => (v == null ? '—' : v.toFixed(2));
  return (
    <>
      <Panel title="Feedback analytics" action={<div className="row"><TextField label="From" type="date" value={from} onChange={setFrom} /><TextField label="To" type="date" value={to} onChange={setTo} /></div>}>
        <ErrorBox error={error} retry={reload} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <div className="grid g-4">
            <Stat icon={FiMessageCircle} label="Total feedback" value={String(data.total)} delta={`${data.pending} awaiting review · ${data.published} published`} feature />
            <Stat icon={FiStar} label="Average overall rating" value={a(data.overall)} delta={`${data.verified} from verified bookings`} />
            <Stat icon={FiUsers} label="Average chauffeur rating" value={a(data.chauffeur)} />
            <Stat icon={FiTruck} label="Average cleanliness rating" value={a(data.vehicle)} />
            <Stat icon={FiCheckCircle} label="Average punctuality" value={a(data.punctuality)} />
            <Stat icon={FiCheckCircle} label="Booking process" value={a(data.booking)} />
            <Stat icon={FiCheckCircle} label="Communication" value={a(data.communication)} />
            <Stat icon={FiCheckCircle} label="Value for money" value={a(data.value)} />
          </div>
        ) : null}
      </Panel>
      {data ? (
        <div className="grid g-2">
          <Panel title="Rating distribution"><HBars data={data.distribution.map((d) => ({ label: `${d.rating} ★`, value: d.n }))} format={(n) => String(n)} /></Panel>
          <Panel title="Ratings by vehicle">{data.vehicles.length ? <HBars data={data.vehicles.map((v) => ({ label: `${v.vehicle} (${v.n})`, value: v.overall }))} format={(n) => n.toFixed(2)} /> : <Empty icon={FiTruck} title="No data yet" />}</Panel>
          <Panel title="Feedback over time">{data.trend.length ? <ColumnChart data={data.trend.map((t) => ({ label: t.month, value: t.n, tip: `${t.n} reviews, average ${t.average}` }))} format={(n) => String(Math.round(n))} /> : <Empty icon={FiMessageCircle} title="No data yet" />}</Panel>
          <Panel title="Average rating by month">{data.trend.length ? <ColumnChart data={data.trend.map((t) => ({ label: t.month, value: t.average }))} format={(n) => n.toFixed(1)} /> : <Empty icon={FiStar} title="No data yet" />}</Panel>
        </div>
      ) : null}
      {data && !data.total ? <div className="muted small">{fmtDate(new Date().toISOString())}: no feedback in this period.</div> : null}
    </>
  );
}
