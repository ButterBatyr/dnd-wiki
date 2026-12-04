import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useSeen } from '../lib/seen';
import { fmtDate } from '../lib/util';
import type { JournalEntry } from '../lib/types';
import MarkdownView from '../components/MarkdownView';

export function JournalList() {
  const { isDm } = useAuth();
  const { isNew } = useSeen();
  const [items, setItems] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('journal_entries').select('*').order('number', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
      .then(({ data }) => { setItems((data as JournalEntry[]) ?? []); setLoading(false); });
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <h1 className="title-rule flex-1 text-3xl">Журнал сессий</h1>
        {isDm && <Link to="/journal/new" className="btn btn-gold btn-sm no-underline">Новая запись</Link>}
      </div>
      {!loading && items.length === 0 && <p className="text-dust">Хроники пока пусты.</p>}
      <ul className="space-y-3">
        {items.map((j) => (
          <li key={j.id}>
            <Link to={`/journal/${j.id}`} className="panel flex items-center gap-4 text-parchment no-underline hover:border-gold">
              <span className="slot pointer-events-none shrink-0 font-display text-2xl text-gold-light" aria-hidden>{j.number ?? '·'}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg text-gold-light">{j.title}</span>
                <span className="text-sm text-dust">{j.played_on ? fmtDate(j.played_on) : 'без даты'}</span>
              </span>
              {isNew('journal', j.id, j.released_at) && <span className="seal">новое</span>}
              {isDm && j.status === 'unreleased' && <span className="badge border-blood text-blood-light">черновик</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function JournalView() {
  const { id } = useParams();
  const nav = useNavigate();
  const { isDm } = useAuth();
  const { mark } = useSeen();
  const [j, setJ] = useState<JournalEntry | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');

  useEffect(() => {
    supabase.from('journal_entries').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (!data) { setState('missing'); return; }
      setJ(data as JournalEntry);
      setState('ok');
      mark('journal', (data as JournalEntry).id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function remove() {
    if (!j || !window.confirm('Удалить эту запись журнала?')) return;
    await supabase.from('journal_entries').delete().eq('id', j.id);
    nav('/journal');
  }

  if (state === 'loading') return <p className="text-dust">Листаем страницы…</p>;
  if (state === 'missing' || !j) return <p className="text-vellum">Запись не найдена. <Link to="/journal">К журналу</Link></p>;

  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <nav className="text-sm text-dust"><Link to="/journal">Журнал</Link></nav>
      {isDm && (
        <div className="panel flex flex-wrap items-center gap-2">
          <span className={`badge ${j.status === 'released' ? 'border-gold text-gold-light' : 'border-blood text-blood-light'}`}>
            {j.status === 'released' ? 'открыто игрокам' : 'черновик'}
          </span>
          <Link className="btn btn-ghost btn-sm no-underline" to={`/journal/${j.id}/edit`}>Редактировать</Link>
          <button className="btn btn-danger btn-sm ml-auto" onClick={remove}>Удалить</button>
        </div>
      )}
      <p className="font-display text-sm text-dust">Сессия {j.number ?? ''} · {j.played_on ? fmtDate(j.played_on) : ''}</p>
      <h1 className="title-rule text-3xl sm:text-4xl">{j.title}</h1>
      <div className="dropcap"><MarkdownView text={j.body} /></div>
    </article>
  );
}

export function JournalEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const [number, setNumber] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [body, setBody] = useState('');
  const [released, setReleased] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) {
      supabase.from('journal_entries').select('number').order('number', { ascending: false, nullsFirst: false }).limit(1)
        .then(({ data }) => { const n = (data as { number: number | null }[] | null)?.[0]?.number; setNumber(String((n ?? 0) + 1)); });
      return;
    }
    supabase.from('journal_entries').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (data) {
        const j = data as JournalEntry;
        setNumber(j.number?.toString() ?? ''); setTitle(j.title); setDate(j.played_on ?? '');
        setBody(j.body); setReleased(j.status === 'released');
      }
      setLoading(false);
    });
  }, [id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const row = {
      number: number ? Number(number) : null,
      title: title.trim(),
      played_on: date || null,
      body,
      status: released ? 'released' : 'unreleased',
      released_at: released ? new Date().toISOString() : null,
    };
    const res = id
      ? await supabase.from('journal_entries').update(row).eq('id', id).select('id').single()
      : await supabase.from('journal_entries').insert(row).select('id').single();
    setBusy(false);
    if (res.error) { setError(res.error.message); return; }
    nav(`/journal/${(res.data as { id: string }).id}`);
  }

  if (loading) return <p className="text-dust">Загружаем…</p>;
  return (
    <form onSubmit={save} className="mx-auto max-w-2xl space-y-4">
      <h1 className="title-rule text-3xl">{id ? 'Правка записи журнала' : 'Новая запись журнала'}</h1>
      <div className="grid gap-4 sm:grid-cols-[6rem_1fr_10rem]">
        <div><label className="label" htmlFor="jn">№ сессии</label><input id="jn" type="number" min={0} className="input" value={number} onChange={(e) => setNumber(e.target.value)} /></div>
        <div><label className="label" htmlFor="jt">Название</label><input id="jt" required className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className="label" htmlFor="jd">Дата игры</label><input id="jd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <div>
        <label className="label" htmlFor="jb">Итоги сессии (Markdown)</label>
        <textarea id="jb" className="input min-h-[16rem]" value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <label className="flex items-center gap-3">
        <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={released} onChange={(e) => setReleased(e.target.checked)} />
        <span>Открыть игрокам</span>
      </label>
      {error && <p role="alert" className="text-blood-light">{error}</p>}
      <div className="flex gap-3">
        <button className="btn btn-gold" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
        <Link to={id ? `/journal/${id}` : '/journal'} className="btn btn-ghost no-underline">Отмена</Link>
      </div>
    </form>
  );
}
