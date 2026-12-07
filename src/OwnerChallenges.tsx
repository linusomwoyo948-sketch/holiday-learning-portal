import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, Trash2, Trophy, X } from 'lucide-react';
import { api, errMsg, fmtDateTime } from './lib';
import { Alert, Btn, Card, Spinner } from './ui';

type Q = { id: string; text: string; options: string[]; marks: number; correct?: number };
type Item = {
  id: string;
  title: string;
  subject: string;
  level: string;
  instructions: string;
  schoolName: string;
  teacherName: string;
  startAt: string;
  endAt: string;
  minutes: number;
  questionCount: number;
  phase: 'upcoming' | 'open' | 'closed';
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string;
  questions?: Q[];
};

// Site owner: every challenge is checked here before learners from other schools see it.
export default function OwnerChallenges() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const r = await api.get('/api/owner/challenges');
      setItems((r.data?.challenges || []) as Item[]);
    } catch (e) {
      setErr(errMsg(e, 'Could not load the challenges.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(c: Item, body: Record<string, unknown>, done: string) {
    setBusy(c.id);
    setErr('');
    setMsg('');
    try {
      await api.post(`/api/owner/challenges/${encodeURIComponent(c.id)}`, body);
      setMsg(done);
      await load();
    } catch (e) {
      setErr(errMsg(e, 'Could not update the challenge.'));
    } finally {
      setBusy('');
    }
  }

  const pending = items.filter((c) => c.status === 'pending');
  const approved = items.filter((c) => c.status === 'approved');

  function row(c: Item) {
    const showing = open === c.id;
    return (
      <li key={c.id} className='py-3'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div className='min-w-0'>
            <div className='font-semibold text-slate-900'>{c.title}</div>
            <div className='text-xs text-slate-500'>
              {c.schoolName} · {c.teacherName} · {c.subject} · {c.level} · {c.questionCount} questions · {c.minutes} min ·{' '}
              {fmtDateTime(c.startAt)} to {fmtDateTime(c.endAt)}
            </div>
          </div>
          <div className='flex flex-wrap gap-2'>
            <Btn variant='ghost' onClick={() => setOpen(showing ? '' : c.id)}>
              {showing ? 'Hide questions' : 'Check questions'}
            </Btn>
            {c.status === 'pending' && (
              <>
                <Btn disabled={busy === c.id} onClick={() => act(c, { status: 'approved' }, `${c.title} approved. Learners from every school can now see it.`)}>
                  <Check className='h-4 w-4' />
                  Approve
                </Btn>
                <Btn
                  variant='secondary'
                  disabled={busy === c.id}
                  onClick={() => {
                    const note = window.prompt('Why is it not approved? The teacher will see this.', '');
                    if (note === null) return;
                    act(c, { status: 'rejected', note }, `${c.title} was not approved.`);
                  }}
                >
                  <X className='h-4 w-4' />
                  Decline
                </Btn>
              </>
            )}
            {c.status === 'approved' && (
              <Btn
                variant='danger'
                disabled={busy === c.id}
                onClick={() => {
                  if (window.confirm(`Remove "${c.title}" and all its results from every school?`)) {
                    act(c, { remove: true }, `${c.title} was removed.`);
                  }
                }}
              >
                <Trash2 className='h-4 w-4' />
                Remove
              </Btn>
            )}
          </div>
        </div>
        {showing && c.questions && (
          <ol className='mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm'>
            {c.instructions && <p className='whitespace-pre-wrap text-slate-700'>{c.instructions}</p>}
            {c.questions.map((q, i) => (
              <li key={q.id}>
                <div className='font-semibold text-slate-900'>
                  {i + 1}. {q.text}
                </div>
                <ul className='ml-4 list-disc text-slate-700'>
                  {q.options.map((o, k) => (
                    <li key={k} className={k === q.correct ? 'font-semibold text-emerald-800' : ''}>
                      {o}
                      {k === q.correct ? ' (correct)' : ''}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </li>
    );
  }

  return (
    <Card>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <Trophy className='h-5 w-5 text-amber-500' />
          <h2 className='text-lg font-bold text-slate-900'>Inter-school challenges</h2>
        </div>
        <Btn variant='ghost' onClick={load} disabled={loading}>
          <RefreshCw className='h-4 w-4' />
          Refresh
        </Btn>
      </div>
      <p className='mt-1 text-sm text-slate-600'>
        Teachers' challenges are seen by learners from every school, so check the questions before approving them.
      </p>
      <div className='mt-3 space-y-3'>
        {err && <Alert>{err}</Alert>}
        {msg && <Alert kind='success'>{msg}</Alert>}
      </div>
      {loading && items.length === 0 ? (
        <Spinner />
      ) : (
        <>
          <h3 className='mt-4 font-bold text-slate-800'>Waiting for approval ({pending.length})</h3>
          {pending.length === 0 ? <p className='text-sm text-slate-500'>Nothing waiting.</p> : <ul className='divide-y divide-slate-100'>{pending.map(row)}</ul>}
          <h3 className='mt-4 font-bold text-slate-800'>Approved ({approved.length})</h3>
          {approved.length === 0 ? <p className='text-sm text-slate-500'>None yet.</p> : <ul className='divide-y divide-slate-100'>{approved.map(row)}</ul>}
        </>
      )}
    </Card>
  );
}
