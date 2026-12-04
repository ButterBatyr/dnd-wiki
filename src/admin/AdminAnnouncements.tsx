import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { usePlayers } from '../lib/players';
import { PlayerPicker } from '../components/PlayerPicker';
import { fmtDate, fmtTime } from '../lib/util';
import type { Announcement } from '../lib/types';

// Послания мастера: всплывают поверх экрана у игроков (всем или выбранным), пока те не нажмут «Понятно»
export default function AdminAnnouncements() {
  const players = usePlayers().filter((p) => p.role !== 'dm');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [list, setList] = useState<Announcement[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(30);
    setList((data as Announcement[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!all && picked.length === 0) { setMsg({ ok: false, text: 'Выберите хотя бы одного игрока.' }); return; }
    const { error } = await supabase.from('announcements').insert({
      title: title.trim() || null, body: body.trim(), target_all: all, target_ids: all ? [] : picked,
    });
    if (error) { setMsg({ ok: false, text: error.message }); return; }
    setTitle(''); setBody('');
    setMsg({ ok: true, text: 'Отправлено. Игроки, которые сейчас на сайте, увидят его сразу, остальные при входе.' });
    load();
  }

  async function remove(id: string) {
    await supabase.from('announcements').delete().eq('id', id);
    load();
  }

  const nameList = (ids: string[]) => ids.map((id) => players.find((p) => p.id === id)?.display_name ?? '?').join(', ');

  return (
    <div className="space-y-6">
      <form onSubmit={send} className="panel space-y-3">
        <h2 className="text-xl">Сообщение поверх экрана</h2>
        <input className="input" maxLength={80} placeholder="Заголовок (необязательно)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Заголовок" />
        <textarea className="input min-h-[6rem]" required maxLength={1500} placeholder="Текст сообщения" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Текст" />
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={all} className={`btn btn-sm ${all ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setAll(true)}>Всем игрокам</button>
          <button type="button" aria-pressed={!all} className={`btn btn-sm ${!all ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setAll(false)}>Выбранным</button>
        </div>
        {!all && <PlayerPicker players={players} value={picked} onChange={setPicked} />}
        {msg && <p role="status" className={msg.ok ? 'text-gold-light' : 'text-blood-light'}>{msg.text}</p>}
        <button className="btn btn-gold">Отправить</button>
      </form>

      <section className="space-y-2">
        <h3 className="text-lg">Отправленные</h3>
        {list.length === 0 && <p className="text-dust">Пока ничего.</p>}
        <ul className="space-y-2">
          {list.map((a) => (
            <li key={a.id} className="panel space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-parchment">{a.title || 'Без заголовка'}</span>
                <span className="badge border-gold/40 text-vellum">{a.target_all ? 'всем' : nameList(a.target_ids)}</span>
                <span className="ml-auto text-sm text-dust">{fmtDate(a.created_at)} {fmtTime(a.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm text-vellum">{a.body}</p>
              <button className="btn btn-danger btn-sm" onClick={() => remove(a.id)}>Удалить</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
