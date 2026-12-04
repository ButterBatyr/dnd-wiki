import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/settings';
import type { Category, Entry } from '../lib/types';
import { descendantIds, orderedCategories } from '../lib/util';
import EntryCard from '../components/EntryCard';

const TOP_TAGS = 12;

export default function Browse() {
  const { isDm } = useAuth();
  const { settings } = useSettings();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const cat = params.get('cat') ?? '';
  const tag = params.get('tag') ?? '';
  const st = params.get('st') ?? '';
  const fav = params.get('fav') === '1';
  const mine = params.get('notes') === '1';
  const [cats, setCats] = useState<Category[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tagCounts, setTagCounts] = useState<[string, number][]>([]);
  const [allTags, setAllTags] = useState(false);
  const [tagQuery, setTagQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState(q);

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    setParams(p, { replace: true });
  };

  useEffect(() => {
    supabase.from('categories').select('*').then(({ data }) => setCats((data as Category[]) ?? []));
    supabase.from('entries').select('tags').then(({ data }) => {
      const m = new Map<string, number>();
      (data ?? []).forEach((r: { tags: string[] }) => r.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
      setTagCounts(Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
    });
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    (async () => {
      let query = supabase.from('entries').select('*').order('created_at', { ascending: false }).limit(200);
      const clean = q.replace(/[%,()*]/g, ' ').trim();
      if (clean) query = query.or(`title.ilike.%${clean}%,body.ilike.%${clean}%`);
      if (cat && cats.length) query = query.in('category_id', descendantIds(cats, cat));
      if (tag) query = query.contains('tags', [tag]);
      if (isDm && st) query = query.eq('status', st);
      // Личные фильтры: избранное и записи, к которым у вас есть заметка
      for (const [on, table] of [[fav, 'favorites'], [mine, 'entry_notes']] as const) {
        if (!on) continue;
        const { data } = await supabase.from(table).select('entry_id');
        const ids = ((data as { entry_id: string }[]) ?? []).map((r) => r.entry_id);
        query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
      }
      const { data } = await query;
      if (!live) return;
      setEntries((data as Entry[]) ?? []);
      setLoading(false);
    })();
    return () => { live = false; };
  }, [q, cat, tag, st, fav, mine, cats, isDm]);

  const options = useMemo(() => orderedCategories(cats), [cats]);
  const children = cat ? cats.filter((c) => c.parent_id === cat).sort((a, b) => a.position - b.position) : [];

  // Теги: по умолчанию самые частые, скрытые мастером не показываются в списке
  const hidden = new Set(settings.hiddenTags);
  const visibleTags = tagCounts.filter(([t]) => !hidden.has(t) || t === tag);
  const shown = allTags
    ? visibleTags.filter(([t]) => t.includes(tagQuery.trim().toLowerCase()))
    : visibleTags.slice(0, TOP_TAGS);

  const chip = (on: boolean) => `badge ${on ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-vellum hover:border-gold'}`;

  return (
    <div className="space-y-5">
      <h1 className="title-rule text-3xl">Все записи</h1>
      <form className="grid gap-3 sm:grid-cols-[1fr_auto_auto]" onSubmit={(e) => { e.preventDefault(); set('q', text.trim()); }}>
        <input className="input" type="search" placeholder="Поиск по названию и описанию" value={text} onChange={(e) => setText(e.target.value)} aria-label="Поиск" />
        <select className="input" value={cat} onChange={(e) => set('cat', e.target.value)} aria-label="Раздел">
          <option value="">Все разделы</option>
          {options.map(({ cat: c, depth }) => (
            <option key={c.id} value={c.id}>{'– '.repeat(depth) + c.name}</option>
          ))}
        </select>
        <button className="btn btn-gold">Найти</button>
      </form>

      {children.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {children.map((c) => (
            <button key={c.id} onClick={() => set('cat', c.id)} className="badge border-gold/50 text-gold-light hover:bg-gold/10">
              {c.icon ? `${c.icon} ` : ''}{c.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => set('fav', fav ? '' : '1')} aria-pressed={fav} className={chip(fav)}>★ Избранное</button>
        <button onClick={() => set('notes', mine ? '' : '1')} aria-pressed={mine} className={chip(mine)}>📝 Мои заметки</button>
        {shown.map(([t, n]) => (
          <button key={t} onClick={() => set('tag', tag === t ? '' : t)} className={chip(tag === t)}>#{t} <span className="opacity-60">{n}</span></button>
        ))}
        {visibleTags.length > TOP_TAGS && (
          <button className="badge border-gold/40 text-gold-light" onClick={() => setAllTags(!allTags)}>
            {allTags ? 'Свернуть теги' : `Все теги (${visibleTags.length})`}
          </button>
        )}
        {isDm && (
          <select className="input ml-auto w-auto py-1 text-sm" value={st} onChange={(e) => set('st', e.target.value)} aria-label="Статус">
            <option value="">Любой статус</option>
            <option value="released">Открытые всем</option>
            <option value="shared">Выбранным игрокам</option>
            <option value="unreleased">Скрытые</option>
          </select>
        )}
      </div>
      {allTags && (
        <input className="input" type="search" placeholder="Найти тег" value={tagQuery} onChange={(e) => setTagQuery(e.target.value)} aria-label="Поиск по тегам" />
      )}

      {loading ? <p className="text-dust">Ищем…</p> : entries.length === 0 ? (
        <p className="text-dust">Ничего не найдено. Попробуйте другой запрос или уберите фильтры.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {entries.map((e) => <EntryCard key={e.id} entry={e} category={cats.find((c) => c.id === e.category_id)} />)}
        </div>
      )}
    </div>
  );
}
