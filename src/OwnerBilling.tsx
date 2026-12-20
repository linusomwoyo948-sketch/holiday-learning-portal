import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errMsg, fmtDate, fmtDateTime } from './lib';
import { Alert, Btn, Card, inputCls, labelCls, Spinner } from './ui';
import { kes, type SubInfo } from './Subscription';

type Settings = { monthly: number; yearly: number; trialDays: number; startDays: number; enforced: boolean; startedAt: string };
type SchoolSub = SubInfo & { id: string; name: string; status: string; principalName: string; phone: string };
type Payment = {
  id: string;
  schoolName: string;
  plan: 'month' | 'year' | 'free';
  amount: number;
  phone: string;
  method: 'mpesa' | 'owner';
  status: 'pending' | 'paid' | 'failed';
  receipt: string;
  message: string;
  days: number;
  createdAt: string;
};
type Data = { settings: Settings; mpesa: { configured: boolean; testMode: boolean }; schools: SchoolSub[]; payments: Payment[] };

export default function OwnerBilling() {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState({ monthly: '', yearly: '', trialDays: '14', startDays: '30', enforced: false });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/owner/billing');
      const d = r.data as Data;
      setData(d);
      setForm({
        monthly: d.settings.monthly ? String(d.settings.monthly) : '',
        yearly: d.settings.yearly ? String(d.settings.yearly) : '',
        trialDays: String(d.settings.trialDays),
        startDays: String(d.settings.startDays),
        enforced: d.settings.enforced,
      });
    } catch (e) {
      setErr(errMsg(e, 'Could not load subscriptions.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (data && form.enforced && !data.settings.enforced) {
      const ok = window.confirm(
        `Require payment now? Every school already on the portal gets ${form.startDays} free days to pay. After that, schools that have not paid are closed until they renew.`
      );
      if (!ok) return;
    }
    setSaving(true);
    try {
      const r = await api.post('/api/owner/billing/settings', {
        monthly: Number(form.monthly || 0),
        yearly: Number(form.yearly || 0),
        trialDays: Number(form.trialDays || 0),
        startDays: Number(form.startDays || 0),
        enforced: form.enforced,
      });
      const started = Number(r.data?.started || 0);
      setMsg(started ? `Saved. ${started} schools were given ${form.startDays} free days to pay.` : 'Saved.');
      await load();
    } catch (ex) {
      setErr(errMsg(ex, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  }

  async function addDays(s: SchoolSub) {
    const raw = window.prompt(`How many free days should ${s.name} get?`, '30');
    if (raw === null) return;
    const days = Number(raw);
    if (!Number.isFinite(days) || days < 1) {
      setErr('Enter a number of days, for example 30.');
      return;
    }
    setErr('');
    setMsg('');
    try {
      const r = await api.post('/api/owner/billing/extend', { schoolId: s.id, days });
      setMsg(`${s.name} is now open until ${fmtDate(String(r.data?.until || ''))}.`);
      await load();
    } catch (ex) {
      setErr(errMsg(ex, 'Could not add the days.'));
    }
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const received = data ? data.payments.filter((p) => p.status === 'paid' && p.method === 'mpesa').reduce((t, p) => t + p.amount, 0) : 0;

  return (
    <Card>
      <div className='space-y-4'>
        <div>
          <h2 className='text-lg font-bold text-slate-900'>School subscriptions</h2>
          <p className='text-sm text-slate-600'>
            Principals pay monthly or yearly by M-Pesa through MegaPay, the same as Safiri Booking. The money goes to the
            bank account linked to your MegaPay account.
          </p>
        </div>
        {!data ? (
          err ? <Alert>{err}</Alert> : <Spinner />
        ) : (
          <>
            {!data.mpesa.configured && !data.mpesa.testMode && (
              <Alert kind='info'>
                M-Pesa is not connected yet. In Netlify, add MEGAPAY_API_KEY and MEGAPAY_EMAIL (the same values as Safiri
                Booking) under Environment variables, then trigger a deploy.
              </Alert>
            )}
            {data.mpesa.testMode && <Alert kind='info'>Test mode: payments are simulated on this computer.</Alert>}
            {data.mpesa.configured && <Alert kind='success'>M-Pesa is connected through MegaPay.</Alert>}

            <form onSubmit={save} noValidate className='space-y-3'>
              <div className='grid gap-3 sm:grid-cols-2'>
                <div>
                  <label className={labelCls} htmlFor='price-month'>
                    Price per month (KES)
                  </label>
                  <input id='price-month' className={inputCls} inputMode='numeric' value={form.monthly} onChange={set('monthly')} />
                </div>
                <div>
                  <label className={labelCls} htmlFor='price-year'>
                    Price per year (KES)
                  </label>
                  <input id='price-year' className={inputCls} inputMode='numeric' value={form.yearly} onChange={set('yearly')} />
                </div>
                <div>
                  <label className={labelCls} htmlFor='trial-days'>
                    Free days for each new school
                  </label>
                  <input id='trial-days' className={inputCls} inputMode='numeric' value={form.trialDays} onChange={set('trialDays')} />
                </div>
                <div>
                  <label className={labelCls} htmlFor='start-days'>
                    Free days for schools already on the portal
                  </label>
                  <input
                    id='start-days'
                    className={inputCls}
                    inputMode='numeric'
                    value={form.startDays}
                    disabled={data.settings.enforced}
                    onChange={set('startDays')}
                  />
                </div>
              </div>
              <label className='flex items-start gap-2 text-sm text-slate-800'>
                <input
                  type='checkbox'
                  className='mt-1'
                  checked={form.enforced}
                  onChange={(e) => setForm((f) => ({ ...f, enforced: e.target.checked }))}
                />
                <span>
                  <span className='font-semibold'>Require payment.</span> Schools that have not paid are closed when their free
                  or paid period ends. Their data is kept, and they open again as soon as they pay.
                  {data.settings.enforced && data.settings.startedAt && ` Required since ${fmtDate(data.settings.startedAt)}.`}
                </span>
              </label>
              <Btn type='submit' disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Btn>
            </form>
            {err && <Alert>{err}</Alert>}
            {msg && <Alert kind='success'>{msg}</Alert>}

            <div>
              <h3 className='mb-2 font-semibold text-slate-900'>Schools</h3>
              {data.schools.length === 0 ? (
                <p className='text-sm text-slate-500'>No schools yet.</p>
              ) : (
                <ul className='divide-y divide-slate-100'>
                  {data.schools.map((s) => (
                    <li key={s.id} className='flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between'>
                      <div>
                        <p className='font-medium text-slate-900'>{s.name}</p>
                        <p className='text-xs text-slate-500'>
                          {s.until
                            ? `${s.active ? (s.free ? 'Free until' : 'Paid until') : 'Ended'} ${fmtDate(s.until)}${s.active ? ` · ${s.daysLeft} days left` : ''}`
                            : 'No dates yet'}
                          {s.status === 'suspended' ? ' · paused' : ''}
                        </p>
                      </div>
                      <div className='flex items-center gap-2'>
                        {s.required && (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              s.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {s.active ? 'Open' : 'Closed'}
                          </span>
                        )}
                        <Btn variant='secondary' onClick={() => addDays(s)}>
                          Add free days
                        </Btn>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className='mb-2 flex items-center justify-between gap-2'>
                <h3 className='font-semibold text-slate-900'>Recent payments {received > 0 && `· ${kes(received)} received`}</h3>
                <Btn variant='secondary' onClick={load}>
                  Refresh
                </Btn>
              </div>
              {data.payments.length === 0 ? (
                <p className='text-sm text-slate-500'>No payments yet.</p>
              ) : (
                <ul className='divide-y divide-slate-100'>
                  {data.payments.map((p) => (
                    <li key={p.id} className='flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between'>
                      <div>
                        <p className='text-slate-900'>
                          <span className='font-medium'>{p.schoolName}</span> ·{' '}
                          {p.method === 'owner' ? `${p.days} free days` : `${p.plan === 'year' ? 'Yearly' : 'Monthly'} ${kes(p.amount)} · ${p.phone}`}
                        </p>
                        <p className='text-xs text-slate-500'>
                          {fmtDateTime(p.createdAt)}
                          {p.receipt ? ` · Receipt ${p.receipt}` : ''}
                          {p.status === 'failed' && p.message ? ` · ${p.message}` : ''}
                        </p>
                      </div>
                      <span
                        className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          p.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.status === 'failed'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {p.status === 'paid' ? 'Paid' : p.status === 'failed' ? 'Not paid' : 'Waiting'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
