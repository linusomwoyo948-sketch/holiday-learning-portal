// Checks school subscriptions (simulated M-Pesa) against a local test server started with an empty database.
// Usage: BASE=http://localhost:8787 node local/billing-test.mjs
const BASE = process.env.BASE || 'http://localhost:8787';
const OWNER = 'linusomwoyo948@gmail.com';

let failures = 0;
function check(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}
async function call(method, path, body, email) {
  const headers = { 'content-type': 'application/json' };
  if (email) headers.authorization = 'Bearer local:' + encodeURIComponent(email);
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeSchool(tag) {
  const principal = `principal.${tag}@example.com`;
  const teacher = `teacher.${tag}@example.com`;
  const name = `School ${tag.toUpperCase()}`;
  await call('POST', '/api/principal/request', { principalName: `P ${tag}`, phone: '0700000000', schoolName: name }, principal);
  const school = (await call('GET', '/api/owner/schools', undefined, OWNER)).data.schools.find((s) => s.name === name);
  await call('POST', `/api/owner/schools/${school.id}`, { status: 'approved' }, OWNER);
  await call('POST', '/api/admin/streams', { name: 'Form 2' }, principal);
  const streamId = (await call('GET', '/api/schools/find?name=' + encodeURIComponent(name))).data.streams[0].id;
  await call('POST', '/api/teacher/register', { schoolId: school.id, name: `T ${tag}`, subjects: 'Maths', phone: '0711111111', streamIds: [streamId] }, teacher);
  const t = (await call('GET', '/api/admin/teachers', undefined, principal)).data.teachers[0];
  await call('POST', `/api/admin/teachers/${t.userId || t.id}`, { status: 'approved', streamIds: [streamId] }, principal);
  await call('POST', '/api/teacher/students', { streamId, entries: [{ admissionNo: `${tag}1`, name: 'Amina Wanjiru' }] }, teacher);
  return { school, name, principal, teacher, streamId };
}

const A = await makeSchool('a');
const B = await makeSchool('b');

// Payments are off by default: nothing changes for schools.
let me = (await call('GET', '/api/me', undefined, A.principal)).data;
check(me.subscription && me.subscription.required === false && me.subscription.active === true, 'with payments off, schools stay open');
check((await call('POST', '/api/billing/pay', { plan: 'month', phone: '0712345678' }, A.principal)).status === 400, 'paying is refused until prices are set');

// Owner rules.
check((await call('GET', '/api/owner/billing', undefined, A.principal)).status === 403, 'a principal cannot open the owner billing page');
check((await call('POST', '/api/owner/billing/settings', { monthly: 0, yearly: 0, trialDays: 14, startDays: 0, enforced: true }, OWNER)).status === 400, 'payment cannot be required before prices are set');
const saved = await call('POST', '/api/owner/billing/settings', { monthly: 1500, yearly: 15000, trialDays: 14, startDays: 0, enforced: true }, OWNER);
check(saved.status === 200 && saved.data.started === 3, 'requiring payment gives existing schools their starting free days');
await sleep(300);

// With 0 starting days, both schools are now closed.
me = (await call('GET', '/api/me', undefined, A.principal)).data;
check(me.subscription.required && !me.subscription.active, 'school A is closed once its free days run out');
check((await call('GET', '/api/schools/find?name=School%20A')).status === 403, 'learners cannot find a closed school');
check((await call('POST', '/api/student/login', { schoolId: A.school.id, admissionNo: 'a1', streamId: A.streamId })).status === 403, 'learners cannot sign in to a closed school');
check((await call('GET', '/api/teacher/challenges', undefined, A.teacher)).status === 403, 'teachers of a closed school are blocked');
check((await call('GET', '/api/admin/teachers', undefined, A.principal)).status === 403, 'the principal of a closed school is limited to the Subscription page');
const bill = await call('GET', '/api/billing', undefined, A.principal);
check(bill.status === 200 && bill.data.prices.monthly === 1500 && bill.data.prices.yearly === 15000, 'the principal still sees the prices to renew');
check((await call('GET', '/api/billing', undefined, A.teacher)).status === 403, 'teachers cannot open the subscription page');

// Bad inputs.
check((await call('POST', '/api/billing/pay', { plan: 'month', phone: '12345' }, A.principal)).status === 400, 'an invalid phone number is refused');

// A cancelled payment (test phones ending in 1).
const failPay = await call('POST', '/api/billing/pay', { plan: 'month', phone: '0712345671' }, A.principal);
check(failPay.status === 200 && failPay.data.payment.status === 'pending', 'a payment prompt is sent');
check((await call('POST', '/api/billing/pay', { plan: 'month', phone: '0712345678' }, A.principal)).status === 429, 'a second prompt within a minute is refused');
const failCheck = await call('POST', '/api/billing/check', { id: failPay.data.payment.id }, A.principal);
check(failCheck.data.payment.status === 'failed' && !failCheck.data.subscription.active, 'a cancelled payment leaves the school closed');
check((await call('POST', '/api/billing/check', { id: failPay.data.payment.id }, B.principal)).status === 404, 'another school cannot check this payment');

// A successful yearly payment (the one-minute wait is skipped by using school B).
const payB = await call('POST', '/api/billing/pay', { plan: 'year', phone: '0712345678' }, B.principal);
check(payB.status === 200 && payB.data.payment.amount === 15000, 'the yearly price is charged');
const okB = await call('POST', '/api/billing/check', { id: payB.data.payment.id }, B.principal);
const until = new Date(okB.data.subscription.until).getTime();
check(okB.data.payment.status === 'paid' && okB.data.subscription.active, 'a paid school opens straight away');
check(Math.abs(until - (Date.now() + 365 * 864e5)) < 3 * 864e5, 'a yearly payment opens the school for about a year');
const again = await call('POST', '/api/billing/check', { id: payB.data.payment.id }, B.principal);
check(new Date(again.data.subscription.until).getTime() === until, 'checking the same payment twice does not add time twice');
check((await call('GET', '/api/schools/find?name=School%20B')).status === 200, 'learners can find the school again');
check((await call('POST', '/api/student/login', { schoolId: B.school.id, admissionNo: 'b1', streamId: B.streamId })).status === 200, 'learners can sign in again');
check((await call('GET', '/api/teacher/challenges', undefined, B.teacher)).status === 200, 'teachers can work again');

// Paying ahead adds a month after the current year.
await sleep(61000);
const payB2 = await call('POST', '/api/billing/pay', { plan: 'month', phone: '0712345678' }, B.principal);
const okB2 = await call('POST', '/api/billing/check', { id: payB2.data.payment.id }, B.principal);
const until2 = new Date(okB2.data.subscription.until).getTime();
check(until2 - until > 27 * 864e5 && until2 - until < 32 * 864e5, 'paying early adds the month after the current period ends');

// Owner adds free days to school A.
const ext = await call('POST', '/api/owner/billing/extend', { schoolId: A.school.id, days: 10 }, OWNER);
check(ext.status === 200, 'the owner can add free days');
me = (await call('GET', '/api/me', undefined, A.principal)).data;
check(me.subscription.active && me.subscription.daysLeft === 10, 'school A is open for the 10 added days');
const ob = (await call('GET', '/api/owner/billing', undefined, OWNER)).data;
check(ob.payments.length === 4 && ob.payments.filter((p) => p.status === 'paid').length === 3, 'the owner sees every payment');
check(ob.payments.every((p) => !p.phone || p.phone.includes('***')), 'phone numbers are partly hidden in lists');

// New schools get the trial.
const C = await makeSchool('c');
me = (await call('GET', '/api/me', undefined, C.principal)).data;
check(me.subscription.active && me.subscription.daysLeft === 14 && me.subscription.free, 'a newly approved school gets 14 free days');

// Turning payments off opens everything again.
await call('POST', '/api/owner/billing/settings', { monthly: 1500, yearly: 15000, trialDays: 14, startDays: 0, enforced: false }, OWNER);
await sleep(300);

// Backups include payments.
const bk = await call('POST', '/api/owner/backups', {}, OWNER);
check(bk.status === 200, 'a backup still runs with payments in it');

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll subscription checks passed');
process.exit(failures ? 1 : 0);
