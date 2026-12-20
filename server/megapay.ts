// M-Pesa payments through MegaPay (megapay.co.ke), the same service and requests as Safiri Booking.
// MegaPay sends the M-Pesa PIN prompt to the payer's phone and pays the money into the linked bank account.
// Settings (Netlify > Environment variables): MEGAPAY_API_KEY and MEGAPAY_EMAIL. They stay on the server.
// On a test computer without those settings, payments are simulated so the screens can be tried.

const MEGAPAY_BASE = 'https://megapay.co.ke/backend/v1';

const FRIENDLY: Record<string, string> = {
  '1': 'The M-Pesa balance is not enough for this payment.',
  '1032': 'The payment request was cancelled on the phone.',
  '1037': 'The phone could not be reached. Check it is on and has network, then try again after a minute.',
  '1019': 'The payment request expired before the PIN was entered.',
  '1001': 'This phone is busy with another M-Pesa transaction. Try again in a minute.',
  '1025': 'M-Pesa could not send the prompt. Try again.',
  '9999': 'M-Pesa could not send the prompt. Try again.',
  '2001': 'The M-Pesa PIN entered was wrong.',
};

export type MpesaStatus = { state: 'paid' | 'pending' | 'failed'; message: string; receipt?: string; amount?: number };

function env(name: string): string {
  return (process.env[name] || '').trim();
}

function onHosting(): boolean {
  return !!(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.SITE_ID || process.env.URL);
}

export function megapayConfigured(): boolean {
  return Boolean(env('MEGAPAY_API_KEY') && env('MEGAPAY_EMAIL'));
}

// Simulated payments only on a test computer, never on the live site.
export function simulated(): boolean {
  return !megapayConfigured() && !onHosting();
}

export function mpesaReady(): boolean {
  return megapayConfigured() || simulated();
}

export function normPhone(value: unknown): string | null {
  const d = String(value ?? '').replace(/[^\d]/g, '');
  if (/^0[17]\d{8}$/.test(d)) return '254' + d.slice(1);
  if (/^254[17]\d{8}$/.test(d)) return d;
  if (/^[17]\d{8}$/.test(d)) return '254' + d;
  return null;
}

async function post(path: string, body: Record<string, unknown>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(MEGAPAY_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 300) };
    }
    if (data && typeof data.data === 'object' && data.data) data = { ...data, ...data.data };
    const safe = { ...data };
    delete safe.api_key;
    console.log('megapay', path, res.status, JSON.stringify(safe).slice(0, 600));
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// Sends the M-Pesa PIN prompt. Returns MegaPay's request id, used to check the result.
export async function initiateStk(amount: number, phone: string, ref: string): Promise<{ id: string; message: string }> {
  const reference = ref + '-' + Date.now().toString(36).toUpperCase();
  if (simulated()) {
    // Test computer: a phone ending in 1 simulates a cancelled payment.
    return { id: `SIM-${phone.endsWith('1') ? 'FAIL' : 'OK'}-${reference}`, message: 'Test mode: no real prompt is sent.' };
  }
  const data = await post('/initiatestk', {
    api_key: env('MEGAPAY_API_KEY'),
    email: env('MEGAPAY_EMAIL'),
    amount: Math.round(amount),
    msisdn: phone,
    reference,
  });
  const id = data.transaction_request_id || data.TransactionRequestId || data.transactionRequestId || data.CheckoutRequestID;
  const message = String(data.massage || data.message || data.CustomerMessage || data.ResponseDescription || data.error || '');
  if (!id) throw new Error(message || 'MegaPay did not accept the request.');
  return { id: String(id), message };
}

// Asks MegaPay, server to server, whether the payment went through. Nothing is marked paid without this.
export async function transactionStatus(id: string, expectedAmount: number): Promise<MpesaStatus> {
  if (id.startsWith('SIM-')) {
    if (id.startsWith('SIM-FAIL')) return { state: 'failed', message: FRIENDLY['1032'] };
    return { state: 'paid', message: 'Paid', receipt: 'TEST' + id.slice(-6).toUpperCase(), amount: expectedAmount };
  }
  const data = await post('/transactionstatus', {
    api_key: env('MEGAPAY_API_KEY'),
    email: env('MEGAPAY_EMAIL'),
    transaction_request_id: id,
  });
  const status = String(data.TransactionStatus || data.status || '').toLowerCase();
  const txCode = data.TransactionCode !== undefined && data.TransactionCode !== null ? String(data.TransactionCode) : '';
  const receipt = String(data.TransactionReceipt || '') || undefined;
  const amountRaw = data.TransactionAmount;
  const amount = amountRaw !== undefined && amountRaw !== null && amountRaw !== '' ? Number(amountRaw) : undefined;
  if (['completed', 'success', 'successful', 'paid'].includes(status)) {
    return { state: 'paid', message: 'Paid', receipt, amount };
  }
  if (status === 'failed' || status === 'cancelled' || (txCode && txCode !== '0' && FRIENDLY[txCode])) {
    return { state: 'failed', message: FRIENDLY[txCode] || String(data.ResultDesc || 'The payment did not go through.') };
  }
  return { state: 'pending', message: 'Waiting for the PIN to be entered.' };
}
