import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { fmtDate } from '../lib/util';
import type { Profile, Role } from '../lib/types';

const randomPassword = () => {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => abc[n % abc.length]).join('');
};

export default function AdminUsers() {
  const { session } = useAuth();
  const [users, setUsers] = useState<Profile[]>([]);
  const [strikes, setStrikes] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [reset, setReset] = useState<{ id: string; name: string; password: string } | null>(null);
  const [done, setDone] = useState<{ name: string; password: string } | null>(null);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('strikes').select('player_id'),
    ]);
    setUsers((p.data as Profile[]) ?? []);
    const m: Record<string, number> = {};
    ((s.data as { player_id: string }[]) ?? []).forEach((r) => { m[r.player_id] = (m[r.player_id] ?? 0) + 1; });
    setStrikes(m);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function setRole(u: Profile, role: Role) {
    setError('');
    const { error: err } = await supabase.from('profiles').update({ role }).eq('id', u.id);
    if (err) setError(err.message);
    load();
  }

  async function doReset() {
    if (!reset) return;
    setError('');
    const password = reset.password.trim();
    if (password.length < 6) { setError('Пароль: минимум 6 символов'); return; }
    const res = await supabase.functions.invoke('accounts', { body: { action: 'reset_password', user_id: reset.id, password } });
    const msg = (res.data as { error?: string } | null)?.error;
    if (res.error || msg) {
      setError(msg ?? 'Не удалось сбросить пароль. Проверьте, что функция accounts развёрнута (см. README).');
      return;
    }
    setDone({ name: reset.name, password });
    setReset(null);
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-blood-light">{error}</p>}
      {done && (
        <p role="status" className="panel text-parchment">
          Новый пароль для <b>{done.name}</b>: <code className="text-gold-light">{done.password}</code>. Передайте его игроку лично, он сможет сменить его в профиле.
        </p>
      )}
      <ul className="space-y-3">
        {users.map((u) => (
          <li key={u.id} className="panel space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0">
                <Link to={`/p/${u.id}`} className="font-display text-lg">{u.display_name}</Link>
                <div className="text-sm text-dust">
                  {u.contact_email ? `${u.contact_email} · ` : ''}с {fmtDate(u.created_at)}
                  {(strikes[u.id] ?? 0) > 0 && <span className="ml-2 text-blood-light">☠ {strikes[u.id]}/3</span>}
                </div>
              </div>
              <select className="input ml-auto w-auto" value={u.role} disabled={u.id === session?.user.id}
                onChange={(e) => setRole(u, e.target.value as Role)} aria-label={`Роль: ${u.display_name}`}>
                <option value="player">Игрок</option>
                <option value="dm">Мастер (DM)</option>
              </select>
            </div>
            {reset?.id === u.id ? (
              <div className="flex flex-wrap items-center gap-2">
                <input className="input w-48" value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} aria-label="Новый пароль" />
                <button className="btn btn-gold btn-sm" onClick={doReset}>Задать пароль</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setReset(null)}>Отмена</button>
              </div>
            ) : (
              u.id !== session?.user.id && (
                <button className="btn btn-ghost btn-sm" onClick={() => { setDone(null); setReset({ id: u.id, name: u.display_name ?? '', password: randomPassword() }); }}>
                  Сбросить пароль
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      <p className="text-sm text-dust">Старые пароли посмотреть нельзя (их не знает даже база), поэтому мастер задаёт новый временный. Страйки выдаются в профиле игрока.</p>
    </div>
  );
}
