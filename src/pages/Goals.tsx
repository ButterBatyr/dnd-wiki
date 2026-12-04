import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { nameOf, usePlayers } from '../lib/players';
import type { Goal } from '../lib/types';

const STATUS: Record<Goal['status'], { label: string; cls: string }> = {
  active: { label: 'в процессе', cls: 'border-gold/50 text-vellum' },
  done: { label: 'выполнена', cls: 'border-gold bg-gold/20 text-gold-light' },
  failed: { label: 'провалена', cls: 'border-blood text-blood-light' },
};

function GoalRow({ g, canEdit, onChange, owner }: { g: Goal; canEdit: boolean; onChange: () => void; owner?: string }) {
  const [error, setError] = useState('');
  async function setStatus(status: Goal['status']) {
    const { error: err } = await supabase.from('goals').update({ status, updated_at: new Date().toISOString() }).eq('id', g.id);
    if (err) setError(err.message); else onChange();
  }
  async function remove() {
    if (!window.confirm('Удалить цель?')) return;
    await supabase.from('goals').delete().eq('id', g.id);
    onChange();
  }
  return (
    <li className="panel space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-display text-lg ${g.status === 'done' ? 'text-dust line-through' : 'text-parchment'}`}>{g.title}</span>
        <span className={`badge ${STATUS[g.status].cls}`}>{STATUS[g.status].label}</span>
        {owner && <span className="badge border-gold/30 text-dust">{owner}</span>}
        {g.visibility === 'private' && g.owner_id && <span className="badge border-gold/30 text-dust">личная</span>}
      </div>
      {g.body && <p className="whitespace-pre-wrap text-vellum">{g.body}</p>}
      {canEdit && (
        <div className="flex flex-wrap gap-2 pt-1">
          {g.status !== 'done' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus('done')}>Выполнена</button>}
          {g.status !== 'failed' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus('failed')}>Провалена</button>}
          {g.status !== 'active' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus('active')}>Вернуть в процесс</button>}
          <button className="btn btn-danger btn-sm ml-auto" onClick={remove}>Удалить</button>
        </div>
      )}
      {error && <p role="alert" className="text-blood-light">{error}</p>}
    </li>
  );
}

export default function Goals() {
  const { session, isDm } = useAuth();
  const players = usePlayers();
  const me = session!.user.id;
  const [goals, setGoals] = useState<Goal[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<Goal['kind']>('main');
  const [owner, setOwner] = useState<string>(isDm ? '' : me);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('goals').select('*').order('created_at');
    setGoals((data as Goal[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setError('');
    const { error: err } = await supabase.from('goals').insert({
      title: title.trim(), body: body.trim(), kind, owner_id: owner || null,
      visibility: owner && !shared ? 'private' : 'all',
    });
    if (err) { setError(err.message); return; }
    setTitle(''); setBody(''); setOpen(false);
    load();
  }

  const party = goals.filter((g) => !g.owner_id);
  const mine = goals.filter((g) => g.owner_id === me);
  const others = goals.filter((g) => g.owner_id && g.owner_id !== me);

  const section = (name: string, list: Goal[], editable: (g: Goal) => boolean, showOwner = false) => (
    <section className="space-y-3">
      <h2 className="title-rule text-2xl">{name}</h2>
      {list.length === 0 && <p className="text-dust">Пока пусто.</p>}
      {(['main', 'side'] as const).map((k) => {
        const items = list.filter((g) => g.kind === k);
        if (items.length === 0) return null;
        return (
          <div key={k} className="space-y-2">
            <h3 className="text-sm text-vellum">{k === 'main' ? 'Основные' : 'Побочные'}</h3>
            <ul className="space-y-2">
              {items.map((g) => <GoalRow key={g.id} g={g} canEdit={editable(g)} onChange={load} owner={showOwner ? nameOf(players, g.owner_id) : undefined} />)}
            </ul>
          </div>
        );
      })}
    </section>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-3xl">Цели</h1>
        <button className="btn btn-gold btn-sm" onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Новая цель'}</button>
      </div>

      {open && (
        <form onSubmit={add} className="panel space-y-3">
          <div>
            <label className="label" htmlFor="gt">Цель</label>
            <input id="gt" className="input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="gb">Подробности (необязательно)</label>
            <textarea id="gb" className="input min-h-[4rem]" maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value as Goal['kind'])} aria-label="Тип цели">
              <option value="main">Основная</option>
              <option value="side">Побочная</option>
            </select>
            {isDm && (
              <select className="input w-auto" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Для кого">
                <option value="">Для всего отряда</option>
                {players.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
              </select>
            )}
          </div>
          {owner && (
            <label className="flex items-center gap-3">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={shared} onChange={(e) => setShared(e.target.checked)} />
              <span>Показывать другим игрокам (иначе видно только владельцу и мастеру)</span>
            </label>
          )}
          {error && <p role="alert" className="text-blood-light">{error}</p>}
          <button className="btn btn-gold btn-sm">Добавить</button>
        </form>
      )}

      {section('Цели отряда', party, () => isDm)}
      {section('Мои цели', mine, () => true)}
      {others.length > 0 && section(isDm ? 'Цели игроков' : 'Открытые цели других', others, () => isDm, true)}
    </div>
  );
}
