import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Trash2, Trophy, X } from 'lucide-react';
import { api, errMsg, fmtDateTime } from './lib';
import { Alert, Btn, Card, inputCls, labelCls, Spinner } from './ui';
import { ChallengeBoardView } from './StudentChallenges';

type MyChallenge = {
  id: string;
  title: string;
  subject: string;
  level: string;
  startAt: string;
  endAt: string;
  minutes: number;
  questionCount: number;
  phase: 'upcoming' | 'open' | 'closed';
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string;
  entries: number;
};

type DraftQ = { text: string; options: string[]; correct: number; marks: string };

const STATUS: Record<MyChallenge['status'], [string, string]> = {
  pending: ['Waiting for the site owner to approve', 'bg-amber-100 text-amber-900'],
  approved: ['Approved: open to all schools', 'bg-emerald-100 text-emerald-800'],
  rejected: ['Not approved', 'bg-red-50 text-red-700'],
};

function emptyQ(): DraftQ {
  return { text: '', options: ['', '', '', ''], correct: -1, marks: '1' };
}

function ChallengeForm({ defaultSubject, levels, onCancel, onCreated }: { defaultSubject: string; levels: string[]; onCancel: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(defaultSubject);
  const [level, setLevel] = useState('');
  const [instructions, setInstructions] = useState('');
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const [minutes, setMinutes] = useState('20');
  const [questions, setQuestions] = useState<DraftQ[]>([emptyQ()]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  function update(i: number, patch: Partial<DraftQ>) {
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (!opens || !closes) {
      setErr('Set when the challenge opens and closes.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/api/teacher/challenges', {
        title,
        subject,
        level,
        instructions,
        startAt: new Date(opens).toISOString(),
        endAt: new Date(closes).toISOString(),
        minutes: Number(minutes),
        questions: questions.map((q) => ({
          type: 'mcq',
          text: q.text,
          options: q.options.map((o) => o.trim()).filter((o, idx) => o || idx < 2),
          correct: q.correct,
          marks: Number(q.marks),
        })),
      });
      onCreated();
    } catch (ex) {
      setErr(errMsg(ex, 'Could not save the challenge.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className='space-y-4'>
      <Card>
        <div className='flex items-center justify-between gap-2'>
          <h2 className='text-lg font-bold text-slate-900'>New inter-school challenge</h2>
          <Btn variant='ghost' onClick={onCancel}>
            <X className='h-4 w-4' />
            Cancel
          </Btn>
        </div>
        <p className='mt-1 text-sm text-slate-600'>
          Learners from every school can take part once the site owner approves it. Every question is multiple choice, so
          it is marked automatically.
        </p>
        <div className='mt-4 grid gap-4 sm:grid-cols-2'>
          <div className='sm:col-span-2'>
            <label htmlFor='ch-title' className={labelCls}>
              Title
            </label>
            <input id='ch-title' className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder='December Maths Challenge' />
          </div>
          <div>
            <label htmlFor='ch-subject' className={labelCls}>
              Subject
            </label>
            <input id='ch-subject' className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div>
            <label htmlFor='ch-level' className={labelCls}>
              Class level
            </label>
            <select id='ch-level' className={inputCls} value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value=''>Choose…</option>
              {levels.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor='ch-opens' className={labelCls}>
              Opens
            </label>
            <input id='ch-opens' type='datetime-local' className={inputCls} value={opens} onChange={(e) => setOpens(e.target.value)} />
          </div>
          <div>
            <label htmlFor='ch-closes' className={labelCls}>
              Closes
            </label>
            <input id='ch-closes' type='datetime-local' className={inputCls} value={closes} onChange={(e) => setCloses(e.target.value)} />
          </div>
          <div>
            <label htmlFor='ch-min' className={labelCls}>
              Time limit for each learner (minutes)
            </label>
            <input id='ch-min' type='number' min={1} max={180} className={inputCls} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
          <div className='sm:col-span-2'>
            <label htmlFor='ch-ins' className={labelCls}>
              Instructions (optional)
            </label>
            <textarea id='ch-ins' rows={2} className={inputCls} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          </div>
        </div>
      </Card>

      {questions.map((q, i) => (
        <Card key={i}>
          <div className='flex items-center justify-between gap-2'>
            <h3 className='font-bold text-slate-900'>Question {i + 1}</h3>
            {questions.length > 1 && (
              <Btn variant='ghost' onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))} aria-label={`Remove question ${i + 1}`}>
                <Trash2 className='h-4 w-4' />
              </Btn>
            )}
          </div>
          <textarea rows={2} className={`${inputCls} mt-2`} value={q.text} onChange={(e) => update(i, { text: e.target.value })} placeholder='Type the question' aria-label={`Question ${i + 1}`} />
          <p className='mt-3 text-xs text-slate-500'>Answer choices: tick the correct one.</p>
          <div className='mt-1 space-y-2'>
            {q.options.map((o, idx) => (
              <div key={idx} className='flex items-center gap-2'>
                <input type='radio' name={`correct-${i}`} checked={q.correct === idx} onChange={() => update(i, { correct: idx })} aria-label={`Choice ${idx + 1} is correct`} />
                <input
                  className={inputCls}
                  value={o}
                  onChange={(e) => update(i, { options: q.options.map((x, k) => (k === idx ? e.target.value : x)) })}
                  placeholder={`Choice ${idx + 1}`}
                  aria-label={`Question ${i + 1} choice ${idx + 1}`}
                />
              </div>
            ))}
          </div>
          <div className='mt-3 flex items-center gap-2'>
            <label htmlFor={`marks-${i}`} className='text-sm text-slate-700'>
              Marks
            </label>
            <input id={`marks-${i}`} type='number' min={1} max={100} className={`${inputCls} w-24`} value={q.marks} onChange={(e) => update(i, { marks: e.target.value })} />
          </div>
        </Card>
      ))}
      <Btn variant='secondary' onClick={() => setQuestions((qs) => [...qs, emptyQ()])}>
        <Plus className='h-4 w-4' />
        Add question
      </Btn>
      {err && <Alert>{err}</Alert>}
      <Btn type='submit' disabled={saving} className='w-full'>
        {saving ? 'Sending…' : 'Send to the site owner for approval'}
      </Btn>
    </form>
  );
}

// Teachers' Challenges tab: create challenges for all schools and see the leaderboards.
export default function Challenges({ defaultSubject }: { defaultSubject: string }) {
  const [items, setItems] = useState<MyChallenge[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'list' | 'create'>('list');
  const [board, setBoard] = useState<Parameters<typeof ChallengeBoardView>[0]['board'] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const r = await api.get('/api/teacher/challenges');
      setItems((r.data?.challenges || []) as MyChallenge[]);
      setLevels((r.data?.levels || []) as string[]);
    } catch (e) {
      setErr(errMsg(e, 'Could not load your challenges.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'list' && !board) load();
  }, [mode, board, load]);

  async function openBoard(id: string) {
    setErr('');
    try {
      const r = await api.get(`/api/teacher/challenges/${encodeURIComponent(id)}/board`);
      setBoard(r.data);
    } catch (e) {
      setErr(errMsg(e, 'Could not load the leaderboard.'));
    }
  }

  async function remove(c: MyChallenge) {
    const extra = c.entries ? ` The results of ${c.entries} learner${c.entries === 1 ? '' : 's'} will also be deleted.` : '';
    if (!window.confirm(`Delete the challenge "${c.title}"?${extra}`)) return;
    try {
      await api.delete(`/api/teacher/challenges/${encodeURIComponent(c.id)}`);
      await load();
    } catch (e) {
      setErr(errMsg(e, 'Could not delete the challenge.'));
    }
  }

  if (board) return <ChallengeBoardView board={board} onBack={() => setBoard(null)} />;
  if (mode === 'create') {
    return (
      <ChallengeForm
        defaultSubject={defaultSubject}
        levels={levels}
        onCancel={() => setMode('list')}
        onCreated={() => {
          setNotice('Challenge sent. It opens to all schools once the site owner approves it.');
          setMode('list');
        }}
      />
    );
  }

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h2 className='text-lg font-bold text-slate-900'>Inter-school challenges</h2>
          <p className='text-sm text-slate-600'>
            Set a timed multiple-choice quiz for learners from every school on the portal. Learners appear on the
            leaderboard by first name and school only.
          </p>
        </div>
        <div className='flex gap-2'>
          <Btn variant='ghost' onClick={load} disabled={loading}>
            <RefreshCw className='h-4 w-4' />
            Refresh
          </Btn>
          <Btn
            onClick={() => {
              setNotice('');
              setMode('create');
            }}
          >
            <Plus className='h-4 w-4' />
            New challenge
          </Btn>
        </div>
      </div>
      {notice && <Alert kind='success'>{notice}</Alert>}
      {err && <Alert>{err}</Alert>}
      {loading && items.length === 0 ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card className='text-sm text-slate-500'>You have not set a challenge yet.</Card>
      ) : (
        items.map((c) => (
          <Card key={c.id}>
            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div className='min-w-0'>
                <div className='flex flex-wrap items-center gap-2'>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span>
                  <span className='rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800'>{c.level}</span>
                </div>
                <div className='mt-2 font-bold text-slate-900'>{c.title}</div>
                <div className='text-xs text-slate-500'>
                  {c.subject} · {c.questionCount} questions · {c.minutes} minutes · {fmtDateTime(c.startAt)} to {fmtDateTime(c.endAt)}
                  {c.status === 'approved' ? ` · ${c.entries} learner${c.entries === 1 ? '' : 's'} took part` : ''}
                </div>
                {c.status === 'rejected' && c.reviewNote && <div className='mt-1 text-sm text-red-700'>Reason: {c.reviewNote}</div>}
              </div>
              <div className='flex flex-wrap gap-2'>
                {c.status === 'approved' && (
                  <Btn variant='secondary' onClick={() => openBoard(c.id)}>
                    <Trophy className='h-4 w-4' />
                    Leaderboard
                  </Btn>
                )}
                <Btn variant='ghost' onClick={() => remove(c)} aria-label='Delete challenge'>
                  <Trash2 className='h-4 w-4' />
                </Btn>
              </div>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
