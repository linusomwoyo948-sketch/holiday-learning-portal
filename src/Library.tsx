import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, ExternalLink, Library as LibraryIcon, Paperclip, Plus, Search, Trash2, X } from 'lucide-react';
import { api, errMsg, fmtDate, fmtSize, MAX_FILE_BYTES, statusOf, uploadFileInParts, type Attachment, type StudentSession } from './lib';
import { Alert, Btn, Card, inputCls, labelCls, Spinner } from './ui';

type Kind = 'notes' | 'book' | 'past-paper' | 'revision' | 'video' | 'other';

type Item = {
  id: string;
  teacherName: string;
  title: string;
  subject: string;
  level: string;
  kind: Kind;
  description: string;
  link: string;
  attachment: (Attachment & { url?: string }) | null;
  createdAt: string;
  canDelete?: boolean;
};

const KINDS: Array<{ key: Kind; label: string; plural: string; cls: string }> = [
  { key: 'notes', label: 'Notes', plural: 'Notes', cls: 'bg-emerald-100 text-emerald-800' },
  { key: 'book', label: 'Book', plural: 'Books', cls: 'bg-sky-100 text-sky-800' },
  { key: 'past-paper', label: 'Past paper', plural: 'Past papers', cls: 'bg-violet-100 text-violet-800' },
  { key: 'revision', label: 'Revision', plural: 'Revision', cls: 'bg-amber-100 text-amber-900' },
  { key: 'video', label: 'Video', plural: 'Videos', cls: 'bg-rose-100 text-rose-800' },
  { key: 'other', label: 'Other', plural: 'Other', cls: 'bg-slate-100 text-slate-700' },
];
const kindOf = (k: Kind) => KINDS.find((x) => x.key === k) || KINDS[KINDS.length - 1];
const levelLabel = (l: string) => (l === 'Open to all' ? 'All levels' : l);

const linkCls =
  'inline-flex max-w-full items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100';

type Props =
  | { mode: 'teacher' | 'principal'; defaultSubject?: string }
  | { mode: 'learner'; session: StudentSession; onExpired: () => void };

export default function Library(props: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState('');
  const [kind, setKind] = useState<Kind | ''>('');
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const canAdd = props.mode === 'teacher';
  const token = props.mode === 'learner' ? props.session.token : '';
  const onExpired = props.mode === 'learner' ? props.onExpired : undefined;

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const r = token ? await api.post('/api/student/library', { token }) : await api.get('/api/library');
      setItems((r.data?.items || []) as Item[]);
      setLevels((r.data?.levels || []) as string[]);
    } catch (e) {
      if (onExpired && statusOf(e) === 401) {
        onExpired();
        return;
      }
      setErr(errMsg(e, 'Could not load the library.'));
    } finally {
      setLoading(false);
    }
  }, [token, onExpired]);

  useEffect(() => {
    load();
  }, [load]);

  const subjects = useMemo(
    () => Array.from(new Set(items.map((i) => i.subject.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [items]
  );
  const usedLevels = useMemo(() => levels.filter((l) => items.some((i) => i.level === l)), [levels, items]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => {
      if (subject && i.subject.trim() !== subject) return false;
      if (level && i.level !== level && i.level !== 'Open to all') return false;
      if (kind && i.kind !== kind) return false;
      if (!words.length) return true;
      const hay = `${i.title} ${i.subject} ${i.description} ${i.teacherName} ${i.attachment?.name || ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [items, q, subject, level, kind]);

  async function remove(i: Item) {
    if (!window.confirm(`Remove “${i.title}” from the library? Learners will no longer see it.`)) return;
    setDeletingId(i.id);
    try {
      await api.delete(`/api/library/${i.id}`);
      setItems((prev) => prev.filter((x) => x.id !== i.id));
    } catch (e) {
      setErr(errMsg(e, 'Could not remove the item.'));
    } finally {
      setDeletingId('');
    }
  }

  const filtered = !!(q || subject || level || kind);

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='flex items-center gap-2 text-lg font-bold text-slate-900'>
            <LibraryIcon className='h-5 w-5 text-emerald-700' />
            School library
          </h2>
          <p className='text-sm text-slate-600'>
            {props.mode === 'learner'
              ? 'Books, notes, past papers and links from your teachers, for every class in your school.'
              : 'Books, notes, past papers and links that every learner in the school can open, whatever their class.'}
          </p>
        </div>
        {canAdd && !adding && (
          <Btn onClick={() => setAdding(true)}>
            <Plus className='h-4 w-4' />
            Add to library
          </Btn>
        )}
      </div>

      {canAdd && adding && (
        <AddForm
          levels={levels}
          defaultSubject={props.mode === 'teacher' ? props.defaultSubject || '' : ''}
          onCancel={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await load();
          }}
        />
      )}

      <Card>
        <div className='grid gap-3 sm:grid-cols-4'>
          <div className='relative sm:col-span-2'>
            <Search className='pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400' />
            <input
              aria-label='Search the library'
              className={`${inputCls} pl-9`}
              placeholder='Search by title, subject or teacher'
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select aria-label='Subject' className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value=''>All subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select aria-label='Class level' className={inputCls} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value=''>All levels</option>
            {usedLevels
              .filter((l) => l !== 'Open to all')
              .map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
          </select>
        </div>
        <div className='mt-3 flex flex-wrap gap-2'>
          <button
            type='button'
            onClick={() => setKind('')}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${kind === '' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            Everything
          </button>
          {KINDS.map((k) => (
            <button
              key={k.key}
              type='button'
              onClick={() => setKind(kind === k.key ? '' : k.key)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${kind === k.key ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              {k.plural}
            </button>
          ))}
        </div>
      </Card>

      {err && <Alert>{err}</Alert>}
      {loading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card className='text-sm text-slate-500'>
          <div className='flex items-center gap-2'>
            <BookOpen className='h-5 w-5 text-slate-400' />
            {canAdd
              ? 'The library is empty. Press “Add to library” to share the first book, notes or past paper.'
              : 'The library is empty. Teachers have not added anything yet.'}
          </div>
        </Card>
      ) : (
        <>
          <p className='text-sm text-slate-600'>
            {filtered ? `${shown.length} of ${items.length} items match.` : `${items.length} items.`}
            {filtered && (
              <button
                type='button'
                className='ml-2 font-semibold text-emerald-700 hover:underline'
                onClick={() => {
                  setQ('');
                  setSubject('');
                  setLevel('');
                  setKind('');
                }}
              >
                Clear filters
              </button>
            )}
          </p>
          <div className='grid gap-3 md:grid-cols-2'>
            {shown.map((i) => {
              const k = kindOf(i.kind);
              return (
                <Card key={i.id} className='flex flex-col'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${k.cls}`}>{k.label}</span>
                    <span className='rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700'>
                      {i.subject}
                    </span>
                    <span className='text-xs text-slate-500'>{levelLabel(i.level)}</span>
                  </div>
                  <h3 className='mt-2 break-words text-base font-bold text-slate-900'>{i.title}</h3>
                  {i.description && (
                    <p className='mt-1 whitespace-pre-wrap break-words text-sm text-slate-700'>{i.description}</p>
                  )}
                  <p className='mt-1 text-xs text-slate-500'>
                    Added by {i.teacherName} on {fmtDate(i.createdAt)}
                  </p>
                  <div className='mt-auto flex flex-wrap items-center gap-2 pt-3'>
                    {i.attachment && i.attachment.url && (
                      <a href={i.attachment.url} target='_blank' rel='noreferrer' download={i.attachment.name} className={linkCls}>
                        <Paperclip className='h-4 w-4 shrink-0' />
                        <span className='truncate'>Open file</span>
                        <span className='shrink-0 font-normal text-emerald-700'>({fmtSize(i.attachment.size)})</span>
                      </a>
                    )}
                    {i.link && (
                      <a href={i.link} target='_blank' rel='noreferrer' className={linkCls}>
                        <ExternalLink className='h-4 w-4 shrink-0' />
                        {i.kind === 'video' ? 'Watch' : 'Open link'}
                      </a>
                    )}
                    {i.canDelete && (
                      <Btn variant='ghost' onClick={() => remove(i)} disabled={deletingId === i.id}>
                        <Trash2 className='h-4 w-4' />
                        {deletingId === i.id ? 'Removing…' : 'Remove'}
                      </Btn>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
          {shown.length === 0 && <Card className='text-sm text-slate-500'>Nothing matches. Try other words or clear the filters.</Card>}
        </>
      )}
    </div>
  );
}

function AddForm({
  levels,
  defaultSubject,
  onCancel,
  onSaved,
}: {
  levels: string[];
  defaultSubject: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(defaultSubject);
  const [level, setLevel] = useState('');
  const [kind, setKind] = useState<Kind>('notes');
  const [description, setDescription] = useState('');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pct, setPct] = useState(-1);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (!title.trim()) return setErr('Give the item a title.');
    if (!subject.trim()) return setErr('Enter the subject.');
    if (!level) return setErr('Choose the class level.');
    if (!file && !link.trim()) return setErr('Attach a file or add a link.');
    if (file && file.size > MAX_FILE_BYTES) return setErr(`This file is ${fmtSize(file.size)}. Files must be 20 MB or smaller.`);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { title, subject, level, kind, description, link };
      if (file) {
        payload.file = { contentType: file.type || 'application/octet-stream', ...(await uploadFileInParts(file, 'teacher', '', setPct)) };
      }
      await api.post('/api/library', payload);
      onSaved();
    } catch (ex) {
      setErr(errMsg(ex, 'Could not add the item. Please try again.'));
    } finally {
      setSaving(false);
      setPct(-1);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} noValidate className='space-y-4'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='text-lg font-bold text-slate-900'>Add to the library</h3>
          <Btn variant='ghost' onClick={onCancel}>
            <X className='h-4 w-4' />
            Cancel
          </Btn>
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div className='sm:col-span-2'>
            <label htmlFor='lib-title' className={labelCls}>
              Title
            </label>
            <input
              id='lib-title'
              className={inputCls}
              value={title}
              placeholder='e.g. KCSE Chemistry Paper 1, 2024'
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor='lib-subject' className={labelCls}>
              Subject
            </label>
            <input id='lib-subject' className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div>
            <label htmlFor='lib-level' className={labelCls}>
              Class level
            </label>
            <select id='lib-level' className={inputCls} value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value=''>Choose…</option>
              {levels.map((l) => (
                <option key={l} value={l}>
                  {levelLabel(l)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <span className={labelCls}>Kind of item</span>
          <div className='flex flex-wrap gap-2'>
            {KINDS.map((k) => (
              <button
                key={k.key}
                type='button'
                onClick={() => setKind(k.key)}
                className={`rounded-full px-3 py-1 text-sm font-semibold ${kind === k.key ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor='lib-desc' className={labelCls}>
            Short description (optional)
          </label>
          <textarea
            id='lib-desc'
            rows={3}
            className={inputCls}
            value={description}
            placeholder='What it covers and how learners should use it'
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div>
            <label htmlFor='lib-file' className={labelCls}>
              File
            </label>
            <input
              id='lib-file'
              type='file'
              accept='.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,image/*'
              className='block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-emerald-800'
              onChange={(e) => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
            />
            <p className='mt-1 text-xs text-slate-500'>PDF, Word, PowerPoint, Excel or images, up to 20 MB.</p>
          </div>
          <div>
            <label htmlFor='lib-link' className={labelCls}>
              Or a link (for example a YouTube lesson)
            </label>
            <input id='lib-link' className={inputCls} value={link} placeholder='https://' onChange={(e) => setLink(e.target.value)} />
          </div>
        </div>
        {err && <Alert>{err}</Alert>}
        <Btn type='submit' disabled={saving}>
          {saving ? (pct >= 0 ? `Uploading file ${pct}%…` : 'Saving…') : 'Add to library'}
        </Btn>
      </form>
    </Card>
  );
}
