// Checks inter-school challenges against a local test server started with an empty database.
// Usage: BASE=http://localhost:8787 node local/challenge-test.mjs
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

async function makeSchool(tag, learners) {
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
  await call('POST', '/api/teacher/students', { streamId, entries: learners.map((n, i) => ({ admissionNo: `${tag}${i + 1}`, name: n })) }, teacher);
  const tokens = [];
  for (let i = 0; i < learners.length; i++) {
    tokens.push((await call('POST', '/api/student/login', { schoolId: school.id, admissionNo: `${tag}${i + 1}`, streamId })).data.token);
  }
  return { school, name, principal, teacher, streamId, tokens };
}

const A = await makeSchool('a', ['Amina Wanjiru', 'Brian Otieno']);
const B = await makeSchool('b', ['Chebet Kiprono']);

const now = Date.now();
const body = {
  title: 'December Maths Challenge',
  subject: 'Maths',
  level: 'Form 2',
  startAt: new Date(now - 60000).toISOString(),
  endAt: new Date(now + 3600000).toISOString(),
  minutes: 10,
  questions: [
    { type: 'mcq', text: '2 + 2 = ?', options: ['3', '4', '5'], correct: 1, marks: 1 },
    { type: 'mcq', text: '10 / 2 = ?', options: ['5', '2'], correct: 0, marks: 2 },
  ],
};
const bad = await call('POST', '/api/teacher/challenges', { ...body, questions: [{ type: 'written', text: 'Explain', marks: 2 }] }, A.teacher);
check(bad.status === 400, 'written questions are refused (challenges are marked automatically)');
check((await call('POST', '/api/teacher/challenges', { ...body, level: 'Year 9' }, A.teacher)).status === 400, 'an unknown class level is refused');
const created = await call('POST', '/api/teacher/challenges', body, A.teacher);
check(created.status === 200 && created.data.challenge.status === 'pending', 'teacher creates a challenge; it waits for approval');
const cid = created.data.challenge.id;

let listB = (await call('POST', '/api/student/challenges', { token: B.tokens[0] })).data.challenges;
check(listB.length === 0, 'learners cannot see a challenge before the site owner approves it');
check((await call('POST', `/api/student/challenges/${cid}/start`, { token: B.tokens[0] })).status === 404, 'learners cannot start an unapproved challenge');
check((await call('POST', `/api/owner/challenges/${cid}`, { status: 'approved' }, A.principal)).status === 403, 'only the site owner can approve challenges');
const ownerView = (await call('GET', '/api/owner/challenges', undefined, OWNER)).data.challenges[0];
check(ownerView.questions[0].correct === 1, 'the site owner sees the questions with correct answers to check');
check((await call('POST', `/api/owner/challenges/${cid}`, { status: 'approved' }, OWNER)).status === 200, 'the site owner approves the challenge');

listB = (await call('POST', '/api/student/challenges', { token: B.tokens[0] })).data.challenges;
check(listB.length === 1 && listB[0].schoolName === 'School A', 'a learner at another school now sees the challenge');
const notes = (await call('POST', '/api/student/notifications', { token: B.tokens[0] })).data.items;
check(notes.some((n) => n.title.startsWith('New inter-school challenge')), 'learners get a notification about the new challenge');

const st = await call('POST', `/api/student/challenges/${cid}/start`, { token: B.tokens[0] });
check(st.status === 200 && st.data.challenge.questions.length === 2 && st.data.challenge.questions.every((q) => q.correct === undefined), 'starting shows the questions without the answers');
const sub = await call('POST', `/api/student/challenges/${cid}/submit`, { token: B.tokens[0], answers: { q1: '1', q2: '0' } });
check(sub.data.score === 3 && sub.data.total === 3, 'full marks are given for correct answers (3/3)');
check((await call('POST', `/api/student/challenges/${cid}/start`, { token: B.tokens[0] })).status === 400, 'a learner can take part only once');

await call('POST', `/api/student/challenges/${cid}/start`, { token: A.tokens[0] });
const s2 = await call('POST', `/api/student/challenges/${cid}/submit`, { token: A.tokens[0], answers: { q1: '1', q2: '1' } });
check(s2.data.score === 1, 'a partly correct entry scores 1/3');
await call('POST', `/api/student/challenges/${cid}/start`, { token: A.tokens[1] });
await call('POST', `/api/student/challenges/${cid}/submit`, { token: A.tokens[1], answers: { q1: '0', q2: '0', q9: '3' } });

// Parents can look but not take part
const pin = await call('POST', '/api/student/parent-pin', { token: B.tokens[0], pin: '1234' });
const parent = (await call('POST', '/api/parent/login', { schoolId: B.school.id, admissionNo: 'b1', streamId: B.streamId, pin: '1234' })).data;
check(pin.status === 200 && (await call('POST', `/api/student/challenges/${cid}/start`, { token: parent.token })).status === 403, 'a parent cannot take part for the child');
check((await call('POST', `/api/student/challenges/${cid}/board`, { token: parent.token })).status === 200, 'a parent can see the leaderboard');

const board = (await call('POST', `/api/student/challenges/${cid}/board`, { token: A.tokens[0] })).data;
check(board.entries === 3 && board.learners[0].firstName === 'Chebet' && board.learners[0].schoolName === 'School B', 'the leaderboard ranks the top scorer first');
check(board.myRank === 2 || board.myRank === 3, `a learner sees their own rank (${board.myRank})`);
// Only the learner and school rows: random ids elsewhere can contain letters like "a1".
const boardText = JSON.stringify({ learners: board.learners, schools: board.schools });
check(!boardText.includes('Kiprono') && !boardText.includes('Wanjiru') && !boardText.includes('b1') && !boardText.includes('a1') && !boardText.includes('studentId'), 'the leaderboard shows first names and schools only, no surnames or admission numbers');
check(board.schools[0].schoolName === 'School B' && board.schools[0].averagePercent === 100 && board.schools[1].entries === 2, 'schools are ranked by average score');
check(board.challenge.questions === undefined, 'answers stay hidden while the challenge is open');

const tBoard = await call('GET', `/api/teacher/challenges/${cid}/board`, undefined, B.teacher);
check(tBoard.status === 200 && tBoard.data.learners.length === 3, 'a teacher at another school can see the leaderboard');
const mine = (await call('GET', '/api/teacher/challenges', undefined, A.teacher)).data.challenges[0];
check(mine.status === 'approved' && mine.entries === 3, 'the creating teacher sees 3 learners took part');

// Declined challenge with a note
const c2 = (await call('POST', '/api/teacher/challenges', { ...body, title: 'Second' }, B.teacher)).data.challenge.id;
await call('POST', `/api/owner/challenges/${c2}`, { status: 'rejected', note: 'Please check question 2' }, OWNER);
const bList = (await call('GET', '/api/teacher/challenges', undefined, B.teacher)).data.challenges[0];
check(bList.status === 'rejected' && bList.reviewNote === 'Please check question 2', 'a declined challenge shows the reason to the teacher');
check((await call('POST', '/api/student/challenges', { token: A.tokens[0] })).data.challenges.every((c) => c.id !== c2), 'learners never see a declined challenge');

// Deleting school B removes its learner's result from School A's challenge
await call('POST', `/api/owner/schools/${B.school.id}`, { status: 'suspended' }, OWNER);
await call('POST', `/api/owner/schools/${B.school.id}/delete/start`, { confirm: B.name }, OWNER);
for (let i = 0; i < 20; i++) {
  const r = await call('POST', '/api/owner/schools/delete/step', {}, OWNER);
  if (r.data.finished) break;
}
const after = (await call('POST', `/api/student/challenges/${cid}/board`, { token: A.tokens[0] })).data;
check(after.entries === 2 && after.learners.every((l) => l.schoolName === 'School A'), 'deleting a school removes its learners from leaderboards');
check(!(await call('GET', '/api/owner/challenges', undefined, OWNER)).data.challenges.some((c) => c.id === c2), "deleting a school removes its teachers' challenges");

// Teacher deletes their challenge
check((await call('DELETE', `/api/teacher/challenges/${cid}`, undefined, A.teacher)).status === 200, 'a teacher can delete their own challenge');
check((await call('POST', '/api/student/challenges', { token: A.tokens[0] })).data.challenges.length === 0, 'a deleted challenge disappears for learners');

// Backups include challenges
const bk = await call('POST', '/api/owner/backups', {}, OWNER);
check(bk.status === 200, 'backups still work with challenges added');

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
