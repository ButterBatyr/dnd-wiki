import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import type { ProfileLink } from '../../lib/types';

// «Связи» персонажа игрока: его герой, фракция, родные места. Задаёт мастер.
export default function ProfileLinks({ userId }: { userId: string }) {
  const { isDm } = useAuth();
  const [links, setLinks] = useState<ProfileLink[]>([]);
  const [options, setOptions] = useState<{ id: string; title: string }[]>([]);
  const [target, setTarget] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('profile_links').select('*, entries(id, title, badge, category_id)').eq('user_id', userId);
    setLinks(((data as unknown as ProfileLink[]) ?? []).filter((l) => l.entries));
  }, [userId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!isDm) return;
    supabase.from('entries').select('id, title').order('title').limit(500).then(({ data }) => setOptions((data as { id: string; title: string }[]) ?? []));
  }, [isDm]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setError('');
    const { error: err } = await supabase.from('profile_links').insert({ user_id: userId, entry_id: target, label: label.trim() || null });
    if (err) { setError(err.code === '23505' ? 'Эта связь уже есть.' : err.message); return; }
    setTarget(''); setLabel('');
    load();
  }
  async function remove(id: string) {
    await supabase.from('profile_links').delete().eq('id', id);
    load();
  }

  if (links.length === 0 && !isDm) return null;
  return (
    <section className="space-y-3">
      <h2 className="title-rule text-2xl">Связи</h2>
      {links.length === 0 && <p className="text-dust">Связей пока нет.</p>}
      <ul className="flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.id} className="flex items-center gap-2 border-2 border-gold/30 bg-coal px-2 py-1" style={{ borderRadius: 'var(--radius)' }}>
            {l.label && <span className="text-sm text-dust">{l.label}:</span>}
            <Link to={`/e/${l.entries!.id}`} className="font-display text-parchment no-underline hover:text-gold">{l.entries!.title}</Link>
            {isDm && <button className="text-dust hover:text-blood-light" onClick={() => remove(l.id)} aria-label="Убрать связь">✕</button>}
          </li>
        ))}
      </ul>
      {isDm && (
        <form onSubmit={add} className="panel grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <select className="input" required value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Запись">
            <option value="">— запись —</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
          <input className="input" maxLength={60} placeholder="Кто это (герой, фракция…)" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Подпись" />
          <button className="btn btn-gold btn-sm">Связать</button>
          {error && <p role="alert" className="text-blood-light sm:col-span-3">{error}</p>}
        </form>
      )}
    </section>
  );
}
