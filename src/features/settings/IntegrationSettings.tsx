import { useState } from 'react';
import { FiCheckCircle } from 'react-icons/fi';
import { api, useApi } from '../../lib/api';
import { NumberField, SelectField, TextField, ToggleField } from '../../components/forms';
import { useAction } from '../../lib/hooks';
import { ErrorBox, Loading } from '../../components/feedback';
import { Badge, Panel } from '../../components/ui';
import { fmtDateTime } from '../../lib/format';
import { useSettingsForm, type S, type Secrets } from './settingsShared';

/* ---------- Google APIs ---------- */

const GOOGLE_KEYS = ['maps.provider', 'maps.countryCodes', 'maps.defaultCountry', 'maps.autocompleteEnabled', 'maps.placesEnabled', 'maps.routesEnabled', 'maps.geocodingEnabled', 'maps.servicePostcodes', 'maps.serviceAreaDropoff'];

type GoogleStatus = {
  provider: string; keyConfigured: boolean; usage: { service: string; ok: number; failed: number; okToday: number | null; failedToday: number | null; avgMs: number | null }[];
  lastFailures: { module: string; at: string; code: string | null; error: string | null; operation: string }[];
  lastSuccess: string | null; lastFailure: string | null; lastFailureError: string | null;
};

export function GoogleSettings({ s, secrets, onSaved }: { s: S; secrets: Secrets; onSaved: () => void }) {
  const f = useSettingsForm(s, onSaved);
  const [key, setKey] = useState('');
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const { data: st, reload } = useApi<GoogleStatus>('/integrations/google');
  const { run, busy, error } = useAction();
  const k = secrets['maps.googleKey'] ?? { configured: false, hint: null };
  const google = f.v['maps.provider'] === 'google';
  const dirty = f.changed.some((x) => GOOGLE_KEYS.includes(x)) || !!key.trim();
  const save = () => run(async () => {
    const settings = Object.fromEntries(GOOGLE_KEYS.filter((x) => f.changed.includes(x)).map((x) => [x, f.v[x]]));
    await api('/settings', { method: 'PUT', body: { settings, secrets: key.trim() ? { mapsGoogleKey: key.trim() } : undefined } });
    setKey(''); onSaved(); reload();
  }, 'Google settings saved');
  const runTest = () => run(async () => {
    setTest(null);
    try {
      const r = await api<{ example: string; services?: Record<string, string> }>('/settings/maps/test', { method: 'POST' });
      setTest({ ok: true, text: `${r.example}${r.services ? ` · ${Object.entries(r.services).map(([a, b]) => `${a}: ${b}`).join(', ')}` : ''}` });
    } catch (e) { setTest({ ok: false, text: (e as Error).message }); }
    reload();
  });
  const status = !google ? { tone: 'draft', label: 'Using OpenStreetMap' } : !k.configured ? { tone: 'failed', label: 'No API key' }
    : !st?.lastSuccess && !st?.lastFailure ? { tone: 'pending', label: 'Not tested yet' }
    : st.lastFailure && (!st.lastSuccess || st.lastFailure > st.lastSuccess) ? { tone: 'failed', label: 'Last test failed' } : { tone: 'succeeded', label: 'Working' };
  return (
    <>
      <Panel title="Google Maps Platform" hint="Address suggestions (Places), driving distance for mileage pricing (Routes) and typed addresses (Geocoding). All calls are made by the server, so the key is never sent to browsers."
        action={<Badge status={status.tone} label={status.label} />}>
        <div className="form-grid">
          <div className="full"><SelectField label="Map provider" value={f.v['maps.provider'] as string} onChange={(v) => f.set('maps.provider', v)}
            options={[{ value: 'google', label: 'Google Maps Platform (recommended)' }, { value: 'osm', label: 'OpenStreetMap (free, light use only)' }]} /></div>
          <div className="full"><TextField label="Google Maps API key" type="password" value={key} onChange={setKey} placeholder={k.configured ? `Saved (ends ${k.hint}). Type to replace.` : 'AIza…'}
            hint="Stored encrypted. In Google Cloud, restrict this server key to the Places API (New), Routes API and Geocoding API, and to your server's IP address." /></div>
          <ToggleField label="Address autocomplete" hint="Suggestions while customers type pick-up and drop-off addresses" checked={!!f.v['maps.autocompleteEnabled']} onChange={(v) => f.set('maps.autocompleteEnabled', v)} onText="On" offText="Off" />
          <ToggleField label="Places API" hint="Google suggestions and place details (off: OpenStreetMap suggestions)" checked={!!f.v['maps.placesEnabled']} onChange={(v) => f.set('maps.placesEnabled', v)} onText="On" offText="Off" />
          <ToggleField label="Routes API" hint="Route mileage and drive time (off: OpenStreetMap routing)" checked={!!f.v['maps.routesEnabled']} onChange={(v) => f.set('maps.routesEnabled', v)} onText="On" offText="Off" />
          <ToggleField label="Geocoding API" hint="Typed addresses and map pins (off: OpenStreetMap)" checked={!!f.v['maps.geocodingEnabled']} onChange={(v) => f.set('maps.geocodingEnabled', v)} onText="On" offText="Off" />
          <TextField label="Allowed countries" value={f.v['maps.countryCodes'] as string} onChange={(v) => f.set('maps.countryCodes', v)} hint="Two-letter codes separated by commas, e.g. gb or gb,ie" />
          <TextField label="Default search country" value={f.v['maps.defaultCountry'] as string} onChange={(v) => f.set('maps.defaultCountry', v)} hint="e.g. gb" />
        </div>
        <ErrorBox error={error} />
        <div className="row wrap" style={{ marginTop: 16 }}>
          <button className="btn gold" disabled={busy || !dirty} onClick={save}>Save</button>
          <button className="btn" disabled={busy || dirty} onClick={runTest}>Test connection</button>
          {k.configured ? <button className="btn danger" disabled={busy} onClick={() => run(async () => { await api('/settings', { method: 'PUT', body: { clearSecrets: ['maps.googleKey'] } }); onSaved(); }, 'Key removed')}>Remove key</button> : null}
        </div>
        {dirty ? <div className="muted small" style={{ marginTop: 8 }}>Save your changes before testing.</div> : null}
        {test ? <div className={test.ok ? 'note' : 'error-box'} style={{ marginTop: 14 }}>{test.ok ? <FiCheckCircle /> : null} {test.text}</div> : null}
      </Panel>
      <Panel title="Service area" hint="The UK postcodes customers can book from on the website and app. Leave it empty to accept any address. Staff bookings and the airports on your airport list are always accepted.">
        <div className="form-grid">
          <div className="full"><TextField label="Postcodes we cover" multiline value={f.v['maps.servicePostcodes'] as string} onChange={(v) => f.set('maps.servicePostcodes', v)}
            placeholder="E, EC, N, NW, SE, SW, W, WC, RM11, RM12, IG"
            hint="Separate with commas. Use an area (SW = all SW postcodes), a district (RM11), a sector (RM11 2) or a full postcode." /></div>
          <ToggleField label="Check the drop-off too" hint="Off: only the pick-up (or delivery address) must be in these postcodes, so trips out of the area are still allowed"
            checked={!!f.v['maps.serviceAreaDropoff']} onChange={(v) => f.set('maps.serviceAreaDropoff', v)} onText="On" offText="Off" />
        </div>
        <div className="row wrap" style={{ marginTop: 16 }}>
          <button className="btn gold" disabled={busy || !dirty} onClick={save}>Save</button>
        </div>
      </Panel>
      <AddressSearchTest areas={f.v['maps.servicePostcodes'] as string} />
      <Panel title="Status and usage" hint="Calls counted by the server over the last 30 days (cached answers are not counted). Google's own console shows billing.">
        <dl className="kv">
          <dt>Last successful test</dt><dd>{st?.lastSuccess ? fmtDateTime(st.lastSuccess) : '—'}</dd>
          <dt>Last failed test</dt><dd>{st?.lastFailure ? <>{fmtDateTime(st.lastFailure)} · {st.lastFailureError}</> : '—'}</dd>
        </dl>
        {st?.usage.length ? (
          <div className="table-wrap" style={{ marginTop: 14 }}><table>
            <thead><tr><th>Service</th><th className="num">Today</th><th className="num">Failed today</th><th className="num">30 days</th><th className="num">Failed (30 days)</th><th className="num">Average time</th></tr></thead>
            <tbody>{st.usage.map((u) => <tr key={u.service}><td>{u.service}</td><td className="num">{u.okToday ?? 0}</td><td className="num">{u.failedToday ?? 0}</td><td className="num">{u.ok}</td><td className="num">{u.failed}</td><td className="num">{u.avgMs != null ? `${u.avgMs} ms` : '—'}</td></tr>)}</tbody>
          </table></div>
        ) : <div className="muted small" style={{ marginTop: 10 }}>No Google calls recorded yet.</div>}
        {st?.lastFailures.length ? (
          <><h4 style={{ marginTop: 16 }}>Last errors</h4>{st.lastFailures.map((x) => <div key={x.module} className="cell-sub">{x.module} · {x.operation} · {fmtDateTime(x.at)}: {x.code ? `[${x.code}] ` : ''}{x.error}</div>)}</>
        ) : null}
      </Panel>
    </>
  );
}

/* ---------- Address search test ---------- */

type TestSuggestion = { label: string; placeId?: string; lat?: number; lng?: number; secondary?: string; postcode?: string | null; hidden?: boolean };
type AreaResult = { label: string; postcode: string | null; ok: boolean; airport?: boolean; message?: string };

/** Type an address as a customer would: shows the suggestions, then the chosen place's postcode and whether we cover it. */
function AddressSearchTest({ areas }: { areas: string }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<TestSuggestion[] | null>(null);
  const [result, setResult] = useState<AreaResult | null>(null);
  const [session, setSession] = useState(() => crypto.randomUUID());
  const { run, busy, error } = useAction();
  const search = () => run(async () => {
    setResult(null);
    const r = await api<{ items: TestSuggestion[] }>('/settings/maps/suggest', { method: 'POST', body: { q, session, areas } });
    setItems(r.items);
  });
  const check = (body: Record<string, unknown>) => run(async () => {
    setResult(await api<AreaResult>('/settings/maps/area-check', { method: 'POST', body: { ...body, areas } }));
    setSession(crypto.randomUUID()); // Google bills the typing and the chosen place as one session
  });
  return (
    <Panel title="Try address search" hint="Uses the saved key and map settings, and the postcodes typed above (saved or not). Each search is a real, billed Google call.">
      <div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 240 }}><TextField label="Address, place or postcode" value={q} onChange={setQ} placeholder="e.g. The Savoy, London or RM11 1AA" /></div>
        <button className="btn" disabled={busy || q.trim().length < 3} onClick={search}>Show suggestions</button>
        <button className="btn" disabled={busy || q.trim().length < 3} onClick={() => check({ text: q })}>Check this address</button>
      </div>
      <ErrorBox error={error} />
      {items ? (items.length ? (
        <div className="table-wrap" style={{ marginTop: 14 }}><table>
          <thead><tr><th>Suggestion</th><th>Postcode</th><th>Customers see it</th><th /></tr></thead>
          <tbody>{items.map((x, i) => (
            <tr key={i}>
              <td>{x.label}{x.secondary ? <div className="cell-sub">{x.secondary}</div> : null}</td>
              <td>{x.postcode ?? <span className="muted">Found when chosen</span>}</td>
              <td>{x.hidden ? <Badge status="failed" label="Hidden: not covered" /> : <Badge status="succeeded" label="Shown" />}</td>
              <td className="num"><button className="btn sm" disabled={busy} onClick={() => check(x.placeId ? { placeId: x.placeId, session } : { text: x.label, point: { lat: x.lat, lng: x.lng } })}>Choose</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <div className="muted small" style={{ marginTop: 10 }}>No suggestions for that.</div>) : null}
      {result ? (
        <div className={result.ok ? 'note' : 'error-box'} style={{ marginTop: 14 }}>
          {result.ok ? <FiCheckCircle /> : null}
          <div><div><strong>{result.label}</strong>{result.postcode ? <> · postcode {result.postcode}</> : null}</div>
          <div style={{ marginTop: 4 }}>{result.airport ? 'Accepted: it is one of your airports.' : result.ok ? (result.postcode ? 'Covered: customers can book from here.' : 'Accepted: no service area is set, so every address is allowed.') : result.message}</div></div>
        </div>
      ) : null}
    </Panel>
  );
}

/* ---------- Stripe status (shown under Settings > Payments) ---------- */

type StripeStatus = {
  enabled: boolean; secretKeyConfigured: boolean; mode: string | null; publishableKeyMode: string | null; modeMismatch: boolean; webhookSecretConfigured: boolean;
  webhookUrl: string; lastWebhookAt: string | null; failedWebhooks: number; webhooksLast7d: number; currency: string;
  lastSuccess: string | null; lastFailure: string | null; lastFailureError: string | null;
};

export function StripeStatusPanel() {
  const { data, error, loading } = useApi<StripeStatus>('/integrations/stripe');
  if (loading && !data) return <Loading />;
  if (!data) return <ErrorBox error={error} />;
  return (
    <Panel title="Stripe status" hint="From the last real connection test and the webhook events received. Test with the button above.">
      <dl className="kv">
        <dt>Environment</dt><dd>{data.mode ? <Badge status={data.mode === 'live' ? 'succeeded' : 'pending'} label={data.mode === 'live' ? 'Live mode' : 'Test mode'} /> : <span className="muted">No secret key</span>}
          {data.modeMismatch ? <div className="field-error">The publishable key is a {data.publishableKeyMode} key but the secret key is a {data.mode} key. Use keys from the same mode.</div> : null}</dd>
        <dt>Currency</dt><dd>{data.currency.toUpperCase()}</dd>
        <dt>Webhook signing secret</dt><dd>{data.webhookSecretConfigured ? <Badge status="succeeded" label="Saved" /> : <Badge status="failed" label="Missing: payments will not be confirmed automatically" />}</dd>
        <dt>Last webhook received</dt><dd>{data.lastWebhookAt ? fmtDateTime(data.lastWebhookAt) : 'None yet'} · {data.webhooksLast7d} in 7 days{data.failedWebhooks ? <> · <span className="field-error">{data.failedWebhooks} failed (see System Monitoring)</span></> : null}</dd>
        <dt>Last successful test</dt><dd>{data.lastSuccess ? fmtDateTime(data.lastSuccess) : '—'}</dd>
        <dt>Last failed test</dt><dd>{data.lastFailure ? <>{fmtDateTime(data.lastFailure)} · {data.lastFailureError}</> : '—'}</dd>
      </dl>
    </Panel>
  );
}

/* ---------- Feedback and logs ---------- */

const FB_KEYS = ['feedback.enabled', 'feedback.requestAfterJourney', 'feedback.notifyEmails', 'feedback.showReviews', 'logs.retentionDays', 'logs.debugEnabled'];

export function FeedbackLogSettings({ s, onSaved }: { s: S; onSaved: () => void }) {
  const f = useSettingsForm(s, onSaved);
  return (
    <>
      <Panel title="Customer feedback">
        <div className="form-grid">
          <ToggleField label="Collect feedback" hint="The website Feedback page and the feedback links in booking emails" checked={!!f.v['feedback.enabled']} onChange={(v) => f.set('feedback.enabled', v)} onText="On" offText="Off" />
          <ToggleField label="Ask after each journey" hint="A 'How was your journey?' email 3 hours after a journey is completed" checked={!!f.v['feedback.requestAfterJourney']} onChange={(v) => f.set('feedback.requestAfterJourney', v)} onText="On" offText="Off" />
          <ToggleField label="Show reviews on the website" hint="Approved reviews the customer agreed to publish" checked={!!f.v['feedback.showReviews']} onChange={(v) => f.set('feedback.showReviews', v)} onText="On" offText="Off" />
          <div className="full"><TextField label="Who is told about new feedback" value={f.v['feedback.notifyEmails'] as string} onChange={(v) => f.set('feedback.notifyEmails', v)} placeholder="Blank = the owner notification emails" hint="Email addresses separated by commas" /></div>
        </div>
      </Panel>
      <Panel title="System logs">
        <div className="form-grid">
          <NumberField label="Keep logs for (days)" value={f.v['logs.retentionDays'] as number} onChange={(v) => f.set('logs.retentionDays', v ?? 180)} min={7} max={3650} hint="Older entries are deleted automatically" />
          <ToggleField label="Record debug entries" hint="Also log successful lookups such as Google address searches. Useful when investigating; noisy otherwise." checked={!!f.v['logs.debugEnabled']} onChange={(v) => f.set('logs.debugEnabled', v)} onText="On" offText="Off" />
        </div>
        <ErrorBox error={f.error} />
        <div className="row" style={{ marginTop: 16 }}><button className="btn gold" disabled={f.busy || !f.changed.some((x) => FB_KEYS.includes(x))} onClick={() => f.save(FB_KEYS)}>Save</button></div>
      </Panel>
    </>
  );
}
