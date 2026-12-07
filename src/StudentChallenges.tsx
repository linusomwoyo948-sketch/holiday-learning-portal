import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Medal, RefreshCw, Timer, Trophy } from 'lucide-react';
import { api, errMsg, fmtDateTime, statusOf, type StudentSession } from './lib';
import { Alert, Btn, Card, Spinner } from './ui';

type Phase = 'upcoming' | 'open' | 'closed';

type ChallengeQ = { id: string; text: string; options: string[]; marks: number; correct?: number };

type ChallengeInfo = {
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
  totalMarks: number;
  questionCount: number;
  phase: Phase;
  questions?: ChallengeQ[];
};

type ListItem = ChallengeInfo & {
  mine: { status: 'in_progress' | 'submitted'; score: number | null; total: number; deadline: string } | null;
};

type BoardLearner = { rank: number; firstName: string; schoolName: string; score: number; total: number; seconds: number; me?: boolean };
type BoardSchool = { rank: number; schoolName: string; entries: number; averagePercent: number; me?: boolean };

type Board = {
  challenge: ChallengeInfo;
  entries: number;
  learners: BoardLearner[];
  schools: BoardSchool[];
  myRank?: number | null;
  myAnswers?: Record<string, string> | null;
};

type Props = { session: StudentSession; onExpired: () => void; readOnly?: boolean };

function fmtSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m} min ${s} s` : `${s} s`;
}

function badge(text: string, cls: string) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>;
}

// Leaderboard for learners and schools. Shared by learners, teachers and the site owner.
export function ChallengeBoardView({ board, onBack }: { board: Board; onBack: () => void }) {
  const c = board.challenge;
  const closed = c.phase === 'closed';
  return (
    <div className='space-y-4'>
      <Btn variant='ghost' onClick={onBack}>
        <ArrowLeft className='h-4 w-4' />
        Back to challenges
      </Btn>
      <Card>
        <div className='flex flex-wrap items-center gap-2'>
          {badge(c.subject, 'bg-amber-100 text-amber-900')}
          {badge(c.level, 'bg-sky-50 text-sky-800')}
          {closed ? badge('Closed', 'bg-slate-100 text-slate-700') : badge('Still open', 'bg-emerald-100 text-emerald-800')}
        </div>
        <h2 className='mt-2 text-xl font-bold text-slate-900'>{c.title}</h2>
        <p className='text-sm text-slate-600'>
          Set by {c.schoolName} · {board.entries} learner{board.entries === 1 ? '' : 's'} took part
          {closed ? '' : ` · closes ${fmtDateTime(c.endAt)}`}
        </p>
        {board.myRank ? (
          <p className='mt-2 font-semibold text-emerald-800'>
            You are number {board.myRank} of {board.entries}.
          </p>
        ) : null}
      </Card>

      <Card>
        <h3 className='flex items-center gap-2 text-lg font-bold text-slate-900'>
          <Trophy className='h-5 w-5 text-amber-500' />
          Top learners
        </h3>
        {board.learners.length === 0 ? (
          <p className='mt-2 text-sm text-slate-500'>No one has finished this challenge yet.</p>
        ) : (
          <div className='mt-3 overflow-x-auto'>
            <table className='min-w-full text-sm'>
              <thead>
                <tr className='border-b border-slate-200 text-left text-slate-600'>
                  <th className='py-2 pr-3 font-semibold'>#</th>
                  <th className='py-2 pr-3 font-semibold'>Learner</th>
                  <th className='py-2 pr-3 font-semibold'>School</th>
                  <th className='py-2 pr-3 font-semibold'>Score</th>
                  <th className='py-2 font-semibold'>Time</th>
                </tr>
              </thead>
              <tbody>
                {board.learners.map((l, i) => (
                  <tr key={i} className={`border-b border-slate-100 ${l.me ? 'bg-emerald-50 font-semibold' : ''}`}>
                    <td className='py-2 pr-3'>{l.rank <= 3 ? <Medal className={`inline h-4 w-4 ${l.rank === 1 ? 'text-amber-500' : l.rank === 2 ? 'text-slate-400' : 'text-amber-700'}`} /> : l.rank}</td>
                    <td className='py-2 pr-3'>
                      {l.firstName}
                      {l.me ? ' (you)' : ''}
                    </td>
                    <td className='py-2 pr-3 text-slate-600'>{l.schoolName}</td>
                    <td className='py-2 pr-3'>
                      {l.score}/{l.total}
                    </td>
                    <td className='py-2 text-slate-600'>{fmtSeconds(l.seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h3 className='text-lg font-bold text-slate-900'>Schools</h3>
        <p className='text-sm text-slate-600'>Ranked by the average score of their learners who took part.</p>
        {board.schools.length === 0 ? (
          <p className='mt-2 text-sm text-slate-500'>No results yet.</p>
        ) : (
          <ul className='mt-3 divide-y divide-slate-100'>
            {board.schools.map((s) => (
              <li key={s.rank + s.schoolName} className={`flex flex-wrap items-center justify-between gap-2 py-2 text-sm ${s.me ? 'font-semibold text-emerald-900' : ''}`}>
                <span>
                  {s.rank}. {s.schoolName}
                  {s.me ? ' (your school)' : ''}
                </span>
                <span className='text-slate-600'>
                  {s.averagePercent}% average · {s.entries} learner{s.entries === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {closed && c.questions && (
        <Card>
          <h3 className='text-lg font-bold text-slate-900'>Answers</h3>
          <ol className='mt-3 space-y-3'>
            {c.questions.map((q, i) => {
              const mine = board.myAnswers ? board.myAnswers[q.id] : undefined;
              const right = mine !== undefined && Number(mine) === q.correct;
              return (
                <li key={q.id} className='rounded-lg border border-slate-200 p-3 text-sm'>
                  <div className='font-semibold text-slate-900'>
                    {i + 1}. {q.text}
                  </div>
                  <div className='mt-1 text-emerald-800'>Correct answer: {q.options[q.correct ?? 0]}</div>
                  {board.myAnswers && (
                    <div className={right ? 'text-emerald-700' : 'text-red-700'}>
                      Your answer: {mine === undefined ? 'not answered' : q.options[Number(mine)]}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}
    </div>
  );
}

function answersKey(id: string, adm: string) {
  return `holiday-portal-challenge-${id}-${adm}`;
}

function ChallengeTaker({
  session,
  challengeId,
  onDone,
  onExpired,
}: {
  session: StudentSession;
  challengeId: string;
  onDone: (result: { score: number; total: number } | null) => void;
  onExpired: () => void;
}) {
  const [info, setInfo] = useState<ChallengeInfo | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState(0);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const answersRef = useRef<Record<string, string>>({});
  const sentRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api
      .post(`/api/student/challenges/${encodeURIComponent(challengeId)}/start`, { token: session.token })
      .then((r) => {
        if (cancelled) return;
        let local: Record<string, string> = {};
        try {
          local = JSON.parse(window.localStorage.getItem(answersKey(challengeId, session.admissionNo)) || '{}');
        } catch {
          local = {};
        }
        const merged = { ...(r.data.answers || {}), ...local };
        answersRef.current = merged;
        setAnswers(merged);
        setInfo(r.data.challenge as ChallengeInfo);
        setDeadline(Date.parse(r.data.deadline));
        setOffset(Date.parse(r.data.serverNow) - Date.now());
      })
      .catch((e) => {
        if (statusOf(e) === 401) onExpired();
        else if (!cancelled) setErr(errMsg(e, 'Could not open the challenge.'));
      });
    return () => {
      cancelled = true;
    };
  }, [challengeId, session.token, session.admissionNo, onExpired]);

  const submit = useCallback(
    async (auto: boolean) => {
      if (sentRef.current) return;
      if (!auto && !window.confirm('Hand in your answers now? You cannot change them afterwards.')) return;
      sentRef.current = true;
      setSending(true);
      setErr('');
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const r = await api.post(`/api/student/challenges/${encodeURIComponent(challengeId)}/submit`, {
            token: session.token,
            answers: answersRef.current,
          });
          try {
            window.localStorage.removeItem(answersKey(challengeId, session.admissionNo));
          } catch {
            // storage unavailable
          }
          onDone({ score: Number(r.data.score) || 0, total: Number(r.data.total) || 0 });
          return;
        } catch (e) {
          if (statusOf(e) === 401) {
            onExpired();
            return;
          }
          if (attempt === 3) {
            sentRef.current = false;
            setSending(false);
            setErr(errMsg(e, 'Your answers could not be sent. Check your connection and tap Hand in again.'));
            return;
          }
          await new Promise<void>((resolve) => window.setTimeout(resolve, 2000));
        }
      }
    },
    [challengeId, session.token, session.admissionNo, onDone, onExpired],
  );

  useEffect(() => {
    if (!deadline) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [deadline]);

  const left = deadline ? Math.max(0, Math.floor((deadline - (now + offset)) / 1000)) : 0;
  useEffect(() => {
    if (deadline && left === 0 && !sentRef.current) submit(true);
  }, [deadline, left, submit]);

  function choose(qid: string, idx: number) {
    const next = { ...answersRef.current, [qid]: String(idx) };
    answersRef.current = next;
    setAnswers(next);
    try {
      window.localStorage.setItem(answersKey(challengeId, session.admissionNo), JSON.stringify(next));
    } catch {
      // storage unavailable
    }
  }

  if (err && !info) {
    return (
      <div className='space-y-3'>
        <Btn variant='ghost' onClick={() => onDone(null)}>
          <ArrowLeft className='h-4 w-4' />
          Back to challenges
        </Btn>
        <Alert>{err}</Alert>
      </div>
    );
  }
  if (!info || !info.questions) return <Spinner label='Opening the challenge…' />;

  const answered = Object.keys(answers).length;
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');

  return (
    <div className='space-y-4'>
      <div className='sticky top-0 z-10 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-3 shadow-sm'>
        <div className='min-w-0'>
          <div className='truncate font-bold text-slate-900'>{info.title}</div>
          <div className='text-xs text-slate-500'>
            {answered} of {info.questions.length} answered · answers are kept on this phone
          </div>
        </div>
        <div className={`flex items-center gap-1 font-mono text-lg font-bold ${left < 60 ? 'text-red-600' : 'text-emerald-800'}`}>
          <Timer className='h-5 w-5' />
          {mm}:{ss}
        </div>
      </div>
      {info.instructions && <Card className='whitespace-pre-wrap text-sm text-slate-700'>{info.instructions}</Card>}
      {info.questions.map((q, i) => (
        <Card key={q.id}>
          <div className='font-semibold text-slate-900'>
            {i + 1}. {q.text}
          </div>
          <div className='text-xs text-slate-500'>
            {q.marks} mark{q.marks === 1 ? '' : 's'}
          </div>
          <div className='mt-3 space-y-2'>
            {q.options.map((o, idx) => (
              <label
                key={idx}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                  answers[q.id] === String(idx) ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input type='radio' name={q.id} className='mt-0.5' checked={answers[q.id] === String(idx)} onChange={() => choose(q.id, idx)} />
                <span>{o}</span>
              </label>
            ))}
          </div>
        </Card>
      ))}
      {err && <Alert>{err}</Alert>}
      <Btn onClick={() => submit(false)} disabled={sending} className='w-full'>
        {sending ? 'Handing in…' : 'Hand in my answers'}
      </Btn>
    </div>
  );
}

// Learners' Challenges tab: quizzes open to every school on the portal, with leaderboards.
export default function StudentChallenges({ session, onExpired, readOnly }: Props) {
  const [items, setItems] = useState<ListItem[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [taking, setTaking] = useState('');
  const [board, setBoard] = useState<Board | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await api.post('/api/student/challenges', { token: session.token });
      setItems((r.data?.challenges || []) as ListItem[]);
    } catch (e) {
      if (statusOf(e) === 401) {
        onExpired();
        return;
      }
      setErr(errMsg(e, 'Could not load the challenges.'));
      setItems([]);
    }
  }, [session.token, onExpired]);

  useEffect(() => {
    if (!taking && !board) load();
  }, [taking, board, load]);

  async function openBoard(id: string) {
    setLoadingBoard(true);
    setErr('');
    try {
      const r = await api.post(`/api/student/challenges/${encodeURIComponent(id)}/board`, { token: session.token });
      setBoard(r.data as Board);
    } catch (e) {
      if (statusOf(e) === 401) onExpired();
      else setErr(errMsg(e, 'Could not load the leaderboard.'));
    } finally {
      setLoadingBoard(false);
    }
  }

  if (taking) {
    return (
      <ChallengeTaker
        session={session}
        challengeId={taking}
        onExpired={onExpired}
        onDone={(result) => {
          const id = taking;
          setTaking('');
          if (result) {
            setMsg(`Handed in. You scored ${result.score} out of ${result.total}.`);
            openBoard(id);
          }
        }}
      />
    );
  }
  if (board) {
    return (
      <div className='space-y-3'>
        {msg && <Alert kind='success'>{msg}</Alert>}
        <ChallengeBoardView
          board={board}
          onBack={() => {
            setBoard(null);
            setMsg('');
          }}
        />
      </div>
    );
  }
  if (items === null || loadingBoard) return <Spinner />;

  const now = Date.now();
  const groups: Array<{ title: string; list: ListItem[] }> = [
    { title: 'Open now', list: items.filter((c) => c.phase === 'open') },
    { title: 'Coming up', list: items.filter((c) => c.phase === 'upcoming') },
    { title: 'Finished', list: items.filter((c) => c.phase === 'closed').reverse() },
  ];

  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h2 className='text-lg font-bold text-slate-900'>Inter-school challenges</h2>
          <p className='text-sm text-slate-600'>
            Timed quizzes open to learners from every school on the portal. Leaderboards show first names and schools only.
          </p>
        </div>
        <Btn variant='ghost' onClick={load}>
          <RefreshCw className='h-4 w-4' />
          Refresh
        </Btn>
      </div>
      {err && <Alert>{err}</Alert>}
      {items.length === 0 && <Card className='text-sm text-slate-500'>No challenges yet. Check back during the holidays.</Card>}
      {groups.map((g) =>
        g.list.length ? (
          <section key={g.title} className='space-y-3'>
            <h3 className='font-bold text-slate-800'>{g.title}</h3>
            {g.list.map((c) => {
              const mine = c.mine;
              const inProgress = mine && mine.status === 'in_progress' && Date.parse(mine.deadline) > now;
              return (
                <Card key={c.id}>
                  <div className='flex flex-wrap items-start justify-between gap-3'>
                    <div className='min-w-0'>
                      <div className='flex flex-wrap items-center gap-2'>
                        {badge(c.subject, 'bg-amber-100 text-amber-900')}
                        {badge(c.level, 'bg-sky-50 text-sky-800')}
                        {mine && mine.status === 'submitted' && badge(`Your score: ${mine.score}/${mine.total}`, 'bg-emerald-100 text-emerald-800')}
                      </div>
                      <div className='mt-2 font-bold text-slate-900'>{c.title}</div>
                      <div className='text-xs text-slate-500'>
                        Set by {c.schoolName} · {c.questionCount} questions · {c.minutes} minutes ·{' '}
                        {c.phase === 'upcoming' ? `opens ${fmtDateTime(c.startAt)}` : c.phase === 'open' ? `closes ${fmtDateTime(c.endAt)}` : `closed ${fmtDateTime(c.endAt)}`}
                      </div>
                    </div>
                    <div className='flex flex-wrap gap-2'>
                      {!readOnly && c.phase === 'open' && !mine && <Btn onClick={() => setTaking(c.id)}>Take part</Btn>}
                      {!readOnly && inProgress && <Btn onClick={() => setTaking(c.id)}>Continue</Btn>}
                      {c.phase !== 'upcoming' && (
                        <Btn variant='secondary' onClick={() => openBoard(c.id)}>
                          <Trophy className='h-4 w-4' />
                          Leaderboard
                        </Btn>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </section>
        ) : null,
      )}
    </div>
  );
}
