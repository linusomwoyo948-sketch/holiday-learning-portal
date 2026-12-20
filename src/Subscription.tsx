import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, CreditCard, Smartphone } from 'lucide-react';
import { api, errMsg, fmtDate, fmtDateTime } from './lib';
import { Alert, Btn, Card, inputCls, labelCls, Spinner } from './ui';

export type SubInfo = { required: boolean; active: boolean; until: string; daysLeft: number; free: boolean };

type Payment = {
  id: string;
  plan: 'month' | 'year' | 'free';
  amount: number;
  phone: string;
  method: 'mpesa' | 'owner';
  status: 'pending' | 'paid' | 'failed';
  receipt: string;
  message: string;
  days: number;
  createdAt: string;
  paidAt: string;
  paidUntil: string;
};

type BillingData = {
  subscription: SubInfo;
  prices: { monthly: number; yearly: number };
  mpesaReady: boolean;
  testMode: boolean;
  phone: string;
  payments: Payment[];
};

export const kes = (n: number) => `KES ${Math.round(n).toLocaleString('en-KE')}`;

// One line about the school's subscription, used on this page and in the reminder strip.
export function subLine(s: SubInfo): string {
  if (!s.active) return `The subscription ended on ${fmtDate(s.until)}.`;
  const what = s.free ? 'Free period' : 'Paid';
  const left = s.daysLeft === 1 ? '1 day left' : `${s.daysLeft} days left`;
  return `${what} until ${fmtDate(s.until)} (${left}).`;
}

function paymentLabel(p: Payment): string {
  if (p.method === 'owner') return `${p.days} free days added by the site owner`;
  return `${p.plan === 'year' ? '1 year' : '1 month'} · ${kes(p.amount)} · M-Pesa ${p.phone}`;
}

export default function Subscription({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<BillingData | null>(null);
  const [err, setErr] = useState('');
  const [plan, setPlan] = useState<'month' | 'year'>('year');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState<Payment | null>(null);
  const [result, setResult] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const tries = useRef(0);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/billing');
      const d = r.data as BillingData;
      setData(d);
      setPhone((cur) => cur || d.phone || '');
    } catch (e) {
      setErr(errMsg(e, 'Could not load the subscription.'));
    }
  }, []);

  useEffect(() => {
    load();
    return () => window.clearTimeout(timer.current);
  }, [load]);

  const check = useCallback(
    async (p: Payment) => {
      tries.current += 1;
      try {
        const r = await api.post('/api/billing/check', { id: p.id });
        const pay = r.data.payment as Payment;
        if (pay.status === 'paid') {
          setWaiting(null);
          setResult({ kind: 'success', text: `Payment received${pay.receipt ? ` (M-Pesa ${pay.receipt})` : ''}. Thank you. The school is open until ${fmtDate(pay.paidUntil)}.` });
          await load();
          onChanged();
          return;
        }
        if (pay.status === 'failed') {
          setWaiting(null);
          setResult({ kind: 'error', text: pay.message || 'The payment did not go through. Please try again.' });
          await load();
          return;
        }
      } catch {
        // keep waiting; a short network drop should not stop the check
      }
      if (tries.current >= 30) {
        setWaiting(null);
        setResult({
          kind: 'error',
          text: 'We have not heard back from M-Pesa yet. If you entered your PIN, the payment will show here within a few minutes. Press Refresh to check.',
        });
        return;
      }
      timer.current = window.setTimeout(() => check(p), 4000);
    },
    [load, onChanged]
  );

  async function pay(e: FormEvent) {
    e.preventDefault();
    setResult(null);
    setBusy(true);
    try {
      const r = await api.post('/api/billing/pay', { plan, phone });
      const p = r.data.payment as Payment;
      setWaiting(p);
      tries.current = 0;
      timer.current = window.setTimeout(() => check(p), 5000);
    } catch (ex) {
      setResult({ kind: 'error', text: errMsg(ex, 'Could not start the payment.') });
    } finally {
      setBusy(false);
    }
  }

  if (err) return <Alert>{err}</Alert>;
  if (!data) return <Spinner />;
  const s = data.subscription;
  const { monthly, yearly } = data.prices;
  const pricesSet = monthly > 0 && yearly > 0;
  const saving = monthly * 12 - yearly;

  return (
    <div className='space-y-4'>
      <Card>
        <div className='flex items-start gap-3'>
          <CheckCircle2 className={`mt-0.5 h-6 w-6 shrink-0 ${s.active ? 'text-emerald-600' : 'text-red-600'}`} />
          <div>
            <h2 className='text-lg font-bold text-slate-900'>
              {!s.required ? 'Your school is open' : s.active ? 'Subscription active' : 'Subscription ended'}
            </h2>
            {s.required ? (
              <p className='text-sm text-slate-600'>
                {subLine(s)}{' '}
                {s.active
                  ? 'Teachers, students and parents can use the portal until then.'
                  : 'Teachers, students and parents cannot use the portal until it is renewed. Nothing has been deleted.'}
              </p>
            ) : (
              <p className='text-sm text-slate-600'>
                The portal is free to use for now. You can still pay ahead, and the time will be added to your school.
              </p>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <form onSubmit={pay} noValidate className='space-y-4'>
          <div>
            <h2 className='text-lg font-bold text-slate-900'>{s.active ? 'Renew or pay ahead' : 'Renew the subscription'}</h2>
            <p className='text-sm text-slate-600'>
              Pay with M-Pesa. You will get a prompt on your phone to enter your M-Pesa PIN. The time is added after the
              current period ends, so paying early loses nothing.
            </p>
          </div>
          {!pricesSet ? (
            <Alert kind='info'>The site owner has not set the subscription prices yet.</Alert>
          ) : (
            <>
              <div className='grid gap-3 sm:grid-cols-2'>
                {(
                  [
                    ['month', 'Monthly', monthly, '1 month for your whole school'],
                    ['year', 'Yearly', yearly, saving > 0 ? `12 months · you save ${kes(saving)}` : '12 months for your whole school'],
                  ] as const
                ).map(([key, label, price, note]) => (
                  <label
                    key={key}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                      plan === key ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-100' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type='radio'
                      name='plan'
                      className='mt-1'
                      checked={plan === key}
                      onChange={() => setPlan(key)}
                    />
                    <span>
                      <span className='block text-sm font-semibold text-slate-900'>{label}</span>
                      <span className='block text-xl font-bold text-slate-900'>{kes(price)}</span>
                      <span className='block text-xs text-slate-600'>{note}</span>
                    </span>
                  </label>
                ))}
              </div>
              <div>
                <label className={labelCls} htmlFor='mpesa-phone'>
                  M-Pesa phone number
                </label>
                <input
                  id='mpesa-phone'
                  className={inputCls}
                  inputMode='tel'
                  placeholder='0712 345 678'
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              {!data.mpesaReady && <Alert kind='info'>M-Pesa payments are not switched on yet. Please contact the site owner.</Alert>}
              {data.testMode && (
                <Alert kind='info'>Test mode: no real money moves. A phone number ending in 1 shows a cancelled payment.</Alert>
              )}
              {waiting ? (
                <div className='flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900'>
                  <Smartphone className='mt-0.5 h-5 w-5 shrink-0' />
                  <div>
                    <p className='font-semibold'>Check your phone</p>
                    <p>
                      Enter your M-Pesa PIN to pay {kes(waiting.amount)}. This page will update by itself when the payment is
                      received.
                    </p>
                  </div>
                </div>
              ) : (
                <Btn type='submit' disabled={busy || !data.mpesaReady}>
                  <CreditCard className='h-4 w-4' />
                  {busy ? 'Sending prompt…' : `Pay ${kes(plan === 'year' ? yearly : monthly)} with M-Pesa`}
                </Btn>
              )}
            </>
          )}
          {result && <Alert kind={result.kind}>{result.text}</Alert>}
        </form>
      </Card>

      <Card>
        <div className='mb-3 flex items-center justify-between gap-2'>
          <h2 className='text-lg font-bold text-slate-900'>Payments</h2>
          <Btn variant='secondary' onClick={load}>
            Refresh
          </Btn>
        </div>
        {data.payments.length === 0 ? (
          <p className='text-sm text-slate-500'>No payments yet.</p>
        ) : (
          <ul className='divide-y divide-slate-100'>
            {data.payments.map((p) => (
              <li key={p.id} className='flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between'>
                <div>
                  <p className='font-medium text-slate-900'>{paymentLabel(p)}</p>
                  <p className='text-xs text-slate-500'>
                    {fmtDateTime(p.createdAt)}
                    {p.receipt ? ` · Receipt ${p.receipt}` : ''}
                    {p.status === 'paid' && p.paidUntil ? ` · open until ${fmtDate(p.paidUntil)}` : ''}
                  </p>
                  {p.status === 'failed' && p.message && <p className='text-xs text-red-700'>{p.message}</p>}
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
      </Card>
    </div>
  );
}
