import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { fmtDate } from '../../lib/util';
import type { Strike } from '../../lib/types';

// Три черепа: сколько страйков получено. Мастер выдаёт и снимает их здесь.
export default function StrikePanel({ playerId, onChanged }: { playerId: string; onChanged?: () => void }) {
  const { isDm, session } = useAuth();
  const [list, setList] = useState<Strike[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const mine = session?.user.id === playerId;

  const load = useCallback(async () => {
    const { data } = await supabase.from('strikes').select('*').eq('player_id', playerId).order('created_at');
    setList((data as Strike[]) ?? []);
  }, [playerId]);
  useEffect(() => { load(); }, [load]);

  async function give() {
    setError('');
    const { error: err } = await supabase.from('strikes').insert({ player_id: playerId, reason: reason.trim() });
    if (err) { setError(err.message); return; }
    setReason('');
    await load();
    onChanged?.();
  }
  async function remove(id: string) {
    await supabase.from('strikes').delete().eq('id', id);
    await load();
    onChanged?.();
  }

  if (!isDm && !mine) return null;
  return (
    <section className="panel space-y-2">
      <div className="flex items-center gap-3">
        <h2 className="text-xl">Страйки</h2>
        <span className="text-2xl tracking-widest" aria-label={`Страйков: ${list.length} из 3`}>
          {[0, 1, 2].map((i) => <span key={i} className={i < list.length ? 'text-blood-light' : 'text-dust/50'}>{i < list.length ? '☠' : '◌'}</span>)}
        </span>
      </div>
      {list.length >= 3 && (
        <p className="border-2 border-blood bg-blood/20 p-2 text-parchment">
          {mine ? 'Вы потеряли право добавлять и менять предметы. Поговорите с мастером.' : 'Игрок не может добавлять и менять предметы.'}
        </p>
      )}
      {list.length === 0 && <p className="text-dust">Страйков нет.</p>}
      <ul className="space-y-1">
        {list.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-sm text-vellum">
            <span>☠ {s.reason || 'без причины'} <span className="text-dust">· {fmtDate(s.created_at)}</span></span>
            {isDm && <button className="btn btn-ghost btn-sm ml-auto" onClick={() => remove(s.id)}>Снять</button>}
          </li>
        ))}
      </ul>
      {isDm && (
        <div className="flex gap-2 pt-1">
          <input className="input" placeholder="Причина страйка" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Причина страйка" />
          <button className="btn btn-danger btn-sm shrink-0" onClick={give}>Выдать страйк</button>
        </div>
      )}
      {error && <p role="alert" className="text-blood-light">{error}</p>}
    </section>
  );
}
