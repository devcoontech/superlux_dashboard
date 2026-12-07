import { useState } from 'react';
import { useApi } from '../../lib/api';
import { ErrorBox, Loading } from '../../components/feedback';
import { Tabs } from '../../components/ui';
import { type Payload } from './settingsShared';
import { EmailSettings } from './EmailSettings';
import { Business } from './BusinessSettings';
import { BookingRules } from './BookingRules';
import { TaxSettings } from './TaxSettings';
import { Payments } from './PaymentSettings';
import { Audit } from './AuditLog';
import { BrandingSettings, CategoryImages } from './BrandingSettings';
import { ChargeTypes } from './ChargeTypes';
import { FeedbackLogSettings, GoogleSettings, StripeStatusPanel } from './IntegrationSettings';

export default function Settings() {
  const [tab, setTab] = useState<'business' | 'booking' | 'charges' | 'tax' | 'payments' | 'email' | 'google' | 'feedback' | 'audit'>('business');
  const { data, error, loading, reload } = useApi<Payload>('/settings');
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'business', label: 'Business details' }, { value: 'booking', label: 'Booking rules' }, { value: 'charges', label: 'Additional charges' }, { value: 'tax', label: 'Tax' }, { value: 'payments', label: 'Payments' }, { value: 'email', label: 'Email (SMTP)' }, { value: 'google', label: 'Google APIs' }, { value: 'feedback', label: 'Feedback & logs' }, { value: 'audit', label: 'Audit log' }]} />
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : null}
      {data && tab === 'business' ? <><Business key={JSON.stringify(data.settings)} s={data.settings} onSaved={reload} /><BrandingSettings key={'b' + JSON.stringify(data.settings)} s={data.settings} onSaved={reload} /><CategoryImages key={'c' + JSON.stringify(data.settings)} s={data.settings} onSaved={reload} /></> : null}
      {tab === 'charges' ? <ChargeTypes /> : null}
      {data && tab === 'booking' ? <BookingRules key={JSON.stringify(data.settings)} s={data.settings} onSaved={reload} /> : null}
      {data && tab === 'tax' ? <TaxSettings key={JSON.stringify(data.settings)} s={data.settings} onSaved={reload} /> : null}
      {data && tab === 'payments' ? <><Payments s={data.settings} secrets={data.secrets} onSaved={reload} /><StripeStatusPanel key={JSON.stringify(data.secrets)} /></> : null}
      {data && tab === 'google' ? <GoogleSettings key={JSON.stringify(data.settings) + JSON.stringify(data.secrets)} s={data.settings} secrets={data.secrets} onSaved={reload} /> : null}
      {data && tab === 'feedback' ? <FeedbackLogSettings key={JSON.stringify(data.settings)} s={data.settings} onSaved={reload} /> : null}
      {data && tab === 'email' ? <EmailSettings s={data.settings} secrets={data.secrets} source={data.mail.source} onSaved={reload} /> : null}
      {tab === 'audit' ? <Audit /> : null}
    </>
  );
}
