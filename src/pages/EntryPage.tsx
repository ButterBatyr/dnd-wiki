import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Img, removeImage } from '../lib/images';
import { useSeen } from '../lib/seen';
import { usePlayers } from '../lib/players';
import { catColor, fmtDate } from '../lib/util';
import type { Category, Entry, Status } from '../lib/types';
import MarkdownView from '../components/MarkdownView';
import EntryBadge from '../components/EntryBadge';
import SuggestEdit from '../components/SuggestEdit';
import FavoriteButton from '../components/FavoriteButton';
import NotesBox from '../components/NotesBox';
import RelatedEntries from '../components/RelatedEntries';
import { PlayerPicker } from '../components/PlayerPicker';

const STATUS_TEXT: Record<Status, string> = {
  released: 'открыто всем игрокам',
  shared: 'открыто выбранным игрокам',
  unreleased: 'скрыто от игроков',
};

export default function EntryPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { isDm } = useAuth();
  const { mark } = useSeen();
  const players = usePlayers();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [secret, setSecret] = useState('');
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      setState('loading');
      const { data } = await supabase.from('entries').select('*').eq('id', id).maybeSingle();
      if (!live) return;
      if (!data) { setState('missing'); return; }
      const e = data as Entry;
      setEntry(e);
      mark('entry', e.id);
      if (e.category_id) {
        const c = await supabase.from('categories').select('*').eq('id', e.category_id).maybeSingle();
        if (live) setCategory((c.data as Category) ?? null);
      }
      if (isDm) {
        const s = await supabase.from('entry_secrets').select('body').eq('entry_id', e.id).maybeSingle();
        if (live) setSecret((s.data as { body: string } | null)?.body ?? '');
      }
      setState('ok');
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isDm]);

  async function setVisibility(status: Status, viewer_ids: string[]) {
    if (!entry) return;
    setError('');
    const { data, error: err } = await supabase.from('entries')
      .update({ status, viewer_ids: status === 'shared' ? viewer_ids : [] })
      .eq('id', entry.id).select().single();
    if (err) setError(err.message); else setEntry(data as Entry);
  }

  async function remove() {
    if (!entry || !window.confirm(`Удалить запись «${entry.title}» навсегда?`)) return;
    const { error: err } = await supabase.from('entries').delete().eq('id', entry.id);
    if (err) { setError(err.message); return; }
    if (entry.image_path) await removeImage(entry.image_path);
    nav('/browse');
  }

  if (state === 'loading') return <p className="text-dust">Разворачиваем свиток…</p>;
  if (state === 'missing' || !entry) {
    return (
      <div>
        <h1 className="text-2xl">Запись не найдена</h1>
        <p className="mt-2 text-vellum">Возможно, мастер ещё не открыл её. <Link to="/browse">К списку записей</Link></p>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <nav className="text-sm text-dust">
        <Link to="/browse">Все записи</Link>
        {category && <> / <Link to={`/browse?cat=${category.id}`}>{category.name}</Link></>}
      </nav>

      {isDm && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${entry.status === 'unreleased' ? 'border-blood text-blood-light' : 'border-gold text-gold-light'}`}>
              {STATUS_TEXT[entry.status]}
            </span>
            <select className="input w-auto py-1 text-sm" value={entry.status} aria-label="Кто видит запись"
              onChange={(e) => setVisibility(e.target.value as Status, entry.viewer_ids)}>
              <option value="unreleased">Скрыто (только мастер)</option>
              <option value="shared">Выбранным игрокам</option>
              <option value="released">Всем игрокам</option>
            </select>
            <Link className="btn btn-ghost btn-sm no-underline" to={`/entry/${entry.id}/edit`}>Редактировать</Link>
            <button className="btn btn-danger btn-sm ml-auto" onClick={remove}>Удалить</button>
          </div>
          {entry.status === 'shared' && (
            <PlayerPicker players={players.filter((p) => p.role !== 'dm')} value={entry.viewer_ids} onChange={(ids) => setVisibility('shared', ids)} />
          )}
          {error && <p className="text-blood-light">{error}</p>}
        </div>
      )}

      <div className="h-1.5 w-full" style={{ background: catColor(category), borderRadius: 'var(--radius)' }} aria-hidden />
      <h1 className="text-3xl sm:text-4xl">{entry.title}</h1>
      <div className="flex flex-wrap items-center gap-3">
        <EntryBadge label={entry.badge} category={category} />
        <FavoriteButton entryId={entry.id} />
      </div>
      {entry.image_path && (
        <Img path={entry.image_path} alt={entry.title} className="frame max-h-[70vh] w-full object-contain p-1" />
      )}
      <p className="text-sm text-dust">Добавлено {fmtDate(entry.created_at)}</p>
      {entry.tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {entry.tags.map((t) => (
            <Link key={t} to={`/browse?tag=${encodeURIComponent(t)}`} className="badge border-gold/40 text-vellum no-underline hover:border-gold">#{t}</Link>
          ))}
        </div>
      )}

      <MarkdownView text={entry.body} />

      <RelatedEntries entryId={entry.id} />

      <NotesBox entryId={entry.id} />

      {!isDm && entry.status === 'released' && <SuggestEdit entry={entry} />}

      {isDm && secret.trim() && (
        <section className="border-2 border-blood/70 bg-blood/10 p-4" style={{ borderRadius: 'var(--radius)' }}>
          <h2 className="mb-2 text-lg text-blood-light">Секрет мастера (игроки этого не видят)</h2>
          <MarkdownView text={secret} />
        </section>
      )}
    </article>
  );
}
