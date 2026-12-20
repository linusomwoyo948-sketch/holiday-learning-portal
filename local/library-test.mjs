// Checks the school library against a local test server started with an empty database.
// Usage: BASE=http://localhost:8787 node local/library-test.mjs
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
async function makeSchool(tag, streams) {
  const principal = `principal.${tag}@example.com`;
  const teachers = [`t1.${tag}@example.com`, `t2.${tag}@example.com`];
  const name = `School ${tag.toUpperCase()}`;
  await call('POST', '/api/principal/request', { principalName: `P ${tag}`, phone: '0700000000', schoolName: name }, principal);
  const school = (await call('GET', '/api/owner/schools', undefined, OWNER)).data.schools.find((s) => s.name === name);
  await call('POST', `/api/owner/schools/${school.id}`, { status: 'approved' }, OWNER);
  for (const s of streams) await call('POST', '/api/admin/streams', { name: s }, principal);
  const found = (await call('GET', '/api/schools/find?name=' + encodeURIComponent(name))).data.streams;
  for (const t of teachers) {
    await call('POST', '/api/teacher/register', { schoolId: school.id, name: `Teacher ${t.slice(0, 2)}`, subjects: 'Maths', phone: '0711111111', streamIds: [found[0].id] }, t);
  }
  for (const t of (await call('GET', '/api/admin/teachers', undefined, principal)).data.teachers) {
    await call('POST', `/api/admin/teachers/${t.userId || t.id}`, { status: 'approved', streamIds: [found[0].id] }, principal);
  }
  // one learner in each class
  await call('POST', '/api/teacher/students', { streamId: found[0].id, entries: [{ admissionNo: `${tag}1`, name: 'Amina Wanjiru' }] }, teachers[0]);
  const tok = (await call('POST', '/api/student/login', { schoolId: school.id, admissionNo: `${tag}1`, streamId: found[0].id })).data.token;
  await call('POST', '/api/student/parent-pin', { token: tok, pin: '1234' });
  return { school, name, principal, teachers, streams: found, tok };
}
const A = await makeSchool('a', ['Form 1 East', 'Form 3 West']);
const B = await makeSchool('b', ['Form 2']);
const [t1, t2] = A.teachers;

const pdf = Buffer.from('%PDF-1.4\n% test paper\n').toString('base64');
const base = { title: 'KCSE Chemistry Paper 1, 2024', subject: 'Chemistry', level: 'Form 4', kind: 'past-paper', description: 'With marking scheme' };
check((await call('POST', '/api/library', { ...base, title: '' }, t1)).status === 400, 'a title is required');
check((await call('POST', '/api/library', { ...base, level: 'Year 12' }, t1)).status === 400, 'an unknown class level is refused');
check((await call('POST', '/api/library', { ...base, kind: 'magazine' }, t1)).status === 400, 'an unknown kind is refused');
check((await call('POST', '/api/library', base, t1)).status === 400, 'a file or a link is required');
check((await call('POST', '/api/library', { ...base, link: 'javascript:alert(1)' }, t1)).status === 400, 'unsafe links are refused');
const withFile = await call('POST', '/api/library', { ...base, file: { name: 'chem-p1-2024.pdf', size: 24, contentType: 'application/pdf', data: pdf } }, t1);
check(withFile.status === 200 && withFile.data.item.attachment && withFile.data.item.attachment.name === 'chem-p1-2024.pdf', 'a teacher adds a past paper with a file');
const withLink = await call('POST', '/api/library', { title: 'Photosynthesis explained', subject: 'Biology', level: 'Open to all', kind: 'video', link: 'https://www.youtube.com/watch?v=abc' }, t2);
check(withLink.status === 200, 'another teacher adds a video link');
check((await call('POST', '/api/library', { ...base, link: 'https://example.com' }, A.principal)).status === 403, 'principals do not add items (teachers do)');
check((await call('POST', '/api/library', { ...base, link: 'https://example.com' })).status === 401, 'signed-out visitors cannot add items');

const teacherView = await call('GET', '/api/library', undefined, t1);
check(teacherView.status === 200 && teacherView.data.items.length === 2, 'teachers see the whole school library');
const mine = teacherView.data.items.find((i) => i.id === withFile.data.item.id);
const theirs = teacherView.data.items.find((i) => i.id === withLink.data.item.id);
check(mine.canDelete === true && theirs.canDelete === false, 'teachers may remove only their own items');
check(!!mine.attachment.url, 'files come with a download link');

const learner = await call('POST', '/api/student/library', { token: A.tok });
check(learner.status === 200 && learner.data.items.length === 2, 'learners see every item in their school library');
check(learner.data.items.every((i) => i.canDelete === undefined), 'learners get no remove option');
check((await call('POST', '/api/student/library', { token: 'nope' })).status === 401, 'an invalid learner session is refused');
const parentTok = (await call('POST', '/api/parent/login', { schoolId: A.school.id, admissionNo: 'a1', streamId: A.streams[0].id, pin: '1234' })).data.token;
if (parentTok) check((await call('POST', '/api/student/library', { token: parentTok })).data.items.length === 2, 'parents can browse the library too');

check((await call('GET', '/api/library', undefined, B.teachers[0])).data.items.length === 0, "another school's teachers cannot see this library");
check((await call('POST', '/api/student/library', { token: B.tok })).data.items.length === 0, "another school's learners cannot see this library");
check((await call('DELETE', `/api/library/${withFile.data.item.id}`, undefined, B.principal)).status === 404, "another school's principal cannot remove items");
check((await call('DELETE', `/api/library/${withFile.data.item.id}`, undefined, t2)).status === 403, "a teacher cannot remove a colleague's item");
check((await call('DELETE', `/api/library/${withLink.data.item.id}`, undefined, A.principal)).status === 200, 'the principal can remove any item in the school');
check((await call('DELETE', `/api/library/${withFile.data.item.id}`, undefined, t1)).status === 200, 'a teacher removes their own item');
check((await call('GET', '/api/library', undefined, t1)).data.items.length === 0, 'removed items are gone');

// School deletion clears the library.
await call('POST', '/api/library', { ...base, file: { name: 'x.pdf', size: 24, contentType: 'application/pdf', data: pdf } }, B.teachers[0]);
await call('POST', `/api/owner/schools/${B.school.id}`, { status: 'suspended' }, OWNER);
const start = await call('POST', `/api/owner/schools/${B.school.id}/delete/start`, { confirm: B.name }, OWNER);
let done = start.data && start.data.finished;
for (let i = 0; i < 20 && !done; i++) done = (await call('POST', '/api/owner/schools/delete/step', {}, OWNER)).data.finished;
check(done, 'a paused school with library items can be deleted');

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll library checks passed');
process.exit(failures ? 1 : 0);
