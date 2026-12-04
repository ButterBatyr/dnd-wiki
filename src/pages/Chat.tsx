import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/settings';
import { Img, removeImage, uploadImage } from '../lib/images';
import { nameOf, usePlayers } from '../lib/players';
import { compressImage, fmtTime } from '../lib/util';
import { rollAdvantage, rollExpr } from '../lib/dice';
import type { Chat as ChatRow, Message } from '../lib/types';
import Lightbox from '../components/Lightbox';
import Modal from '../components/Modal';
import { PlayerPicker } from '../components/PlayerPicker';

const GENERAL = '00000000-0000-0000-0000-000000000001';
const DICE = [4, 6, 8, 10, 12, 20, 100];

function Conversation({ chat, title, onDeleted }: { chat: ChatRow; title: string; onDeleted: () => void }) {
  const { session, profile, isDm } = useAuth();
  const { settings, save } = useSettings();
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canWrite = isDm || settings.chatOpen;
  const me = session!.user.id;

  useEffect(() => {
    setMsgs([]);
    let live = true;
    supabase.from('messages').select('*').eq('chat_id', chat.id).order('created_at', { ascending: false }).limit(100)
      .then(({ data }) => { if (live) setMsgs(((data as Message[]) ?? []).reverse()); });
    const ch = supabase
      .channel(`chat-${chat.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `chat_id=eq.${chat.id}` }, (p) => {
        const m = p.new as Message;
        setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (p) => {
        const id = (p.old as { id?: string }).id;
        if (id) setMsgs((cur) => cur.filter((x) => x.id !== id));
      })
      .subscribe();
    return () => { live = false; supabase.removeChannel(ch); };
  }, [chat.id]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  async function post(body: string, kind: 'text' | 'roll' = 'text', image: string | null = null) {
    const { data, error: err } = await supabase.from('messages').insert({ chat_id: chat.id, body, kind, image_path: image }).select().single();
    if (err) throw err;
    const m = data as Message;
    setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const raw = text.trim();
    if (!raw && !file) return;
    setBusy(true);
    setError('');
    let path: string | null = null;
    try {
      const cmd = raw.match(/^\/(?:r|roll|к)\s+(.+)$/i);
      if (cmd) {
        const r = rollExpr(cmd[1]);
        if (!r) throw new Error('Не понял бросок. Пример: /r 2d6+3');
        await post(`🎲 ${r.text}`, 'roll');
      } else {
        if (file) {
          const { blob, ext } = await compressImage(file, 1600);
          path = await uploadImage(blob, ext, 'chat-images');
        }
        await post(raw, 'text', path);
      }
      setText('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      if (path) await removeImage(path, 'chat-images');
      setError(err instanceof Error ? err.message : 'Не удалось отправить');
    } finally {
      setBusy(false);
    }
  }

  async function quickRoll(kind: number | 'adv' | 'dis') {
    setError('');
    try {
      const r = typeof kind === 'number' ? rollExpr(`d${kind}`) : rollAdvantage(kind);
      if (r) await post(`🎲 ${r.text}`, 'roll');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось бросить');
    }
  }

  async function del(m: Message) {
    const { error: err } = await supabase.from('messages').delete().eq('id', m.id);
    if (err) { setError(err.message); return; }
    if (m.image_path) await removeImage(m.image_path, 'chat-images');
    setMsgs((cur) => cur.filter((x) => x.id !== m.id));
  }

  const toggleChat = useCallback(async () => {
    const err = await save({ ...settings, chatOpen: !settings.chatOpen });
    if (err) setError(err);
  }, [save, settings]);

  async function clearAll() {
    if (!window.confirm('Удалить все сообщения этого чата и их картинки? Это нельзя отменить.')) return;
    const paths = msgs.map((m) => m.image_path).filter((p): p is string => Boolean(p));
    if (paths.length) await supabase.storage.from('chat-images').remove(paths);
    const { error: err } = await supabase.from('messages').delete().eq('chat_id', chat.id);
    if (err) setError(err.message); else setMsgs([]);
  }

  async function deleteChat() {
    if (!window.confirm('Удалить этот чат целиком?')) return;
    const { error: err } = await supabase.from('chats').delete().eq('id', chat.id);
    if (err) setError(err.message); else onDeleted();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-xl">{title}</h2>
        <span className={`badge ${settings.chatOpen ? 'border-gold text-gold-light' : 'border-blood text-blood-light'}`}>
          {settings.chatOpen ? 'чат открыт' : 'чат закрыт'}
        </span>
        {isDm && (
          <span className="ml-auto flex flex-wrap gap-2">
            <button className="btn btn-ghost btn-sm" onClick={toggleChat}>{settings.chatOpen ? 'Закрыть чаты' : 'Открыть чаты'}</button>
            <button className="btn btn-danger btn-sm" onClick={clearAll}>Очистить</button>
            {chat.kind === 'group' && <button className="btn btn-danger btn-sm" onClick={deleteChat}>Удалить чат</button>}
          </span>
        )}
        {!isDm && chat.kind === 'group' && chat.created_by === me && (
          <button className="btn btn-danger btn-sm ml-auto" onClick={deleteChat}>Удалить чат</button>
        )}
      </div>
      {settings.dmSeesAllChats && chat.kind === 'group' && (
        <p className="mb-2 text-xs text-dust">Мастер может читать личные чаты игроков.</p>
      )}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto border-2 border-gold-dark bg-coal/60 p-3" style={{ borderRadius: 'var(--radius)' }} aria-live="polite">
        {msgs.length === 0 && <p className="text-dust">Сообщений пока нет.</p>}
        {msgs.map((m) => {
          const mine = m.user_id === me;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] border-2 px-3 py-2 ${m.kind === 'roll' ? 'border-gold bg-ink' : m.is_dm ? 'border-gold bg-gold/20' : mine ? 'border-gold/40 bg-bark' : 'border-gold/20 bg-coal'}`} style={{ borderRadius: 'var(--radius)' }}>
                <div className="flex items-baseline gap-2 text-xs text-dust">
                  <span className={m.is_dm ? 'font-display text-gold-light' : 'font-display text-vellum'}>{m.author_name}{m.is_dm && ' · мастер'}</span>
                  <span>{fmtTime(m.created_at)}</span>
                  {(isDm || mine) && <button className="ml-auto text-dust hover:text-blood-light" onClick={() => del(m)} aria-label="Удалить сообщение">✕</button>}
                </div>
                {m.image_path && (
                  <button type="button" className="mt-1 block" onClick={() => setZoom(m.image_path)} aria-label="Открыть картинку">
                    <Img path={m.image_path} bucket="chat-images" alt="Картинка из чата" className="max-h-60 object-cover" />
                  </button>
                )}
                {m.body && <p className={`mt-1 whitespace-pre-wrap break-words ${m.kind === 'roll' ? 'font-display text-gold-light' : ''}`}>{m.body}</p>}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {canWrite ? (
        <form onSubmit={send} className="mt-2 space-y-2">
          <div className="flex flex-wrap gap-1" aria-label="Кубики">
            {DICE.map((d) => <button key={d} type="button" className="btn btn-ghost btn-sm" onClick={() => quickRoll(d)}>d{d}</button>)}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => quickRoll('adv')}>d20 +</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => quickRoll('dis')}>d20 −</button>
          </div>
          {file && <p className="text-sm text-vellum">Картинка: {file.name} <button type="button" className="text-gold-light underline" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ''; }}>убрать</button></p>}
          {error && <p role="alert" className="text-blood-light">{error}</p>}
          <div className="flex items-end gap-2">
            <label className="btn btn-ghost cursor-pointer px-3" title="Прикрепить картинку" aria-label="Прикрепить картинку">
              📎
              <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <textarea className="input max-h-32 min-h-[2.75rem] flex-1" rows={1} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Сообщение или /r 2d6+3" aria-label="Сообщение" />
            <button className="btn btn-gold" disabled={busy}>{busy ? '…' : 'Отправить'}</button>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-center text-dust">Чаты закрыты. Мастер откроет их на время сессии.</p>
      )}
      {zoom && <Lightbox path={zoom} bucket="chat-images" alt="Картинка из чата" onClose={() => setZoom(null)} />}
    </div>
  );
}

export default function Chat() {
  const { session } = useAuth();
  const { settings } = useSettings();
  const players = usePlayers();
  const me = session!.user.id;
  const [chats, setChats] = useState<ChatRow[]>([]);
  const [members, setMembers] = useState<Record<string, string[]>>({});
  const [active, setActive] = useState<string | null>(() => (window.matchMedia('(min-width: 768px)').matches ? GENERAL : null));
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [c, m] = await Promise.all([
      supabase.from('chats').select('*').order('created_at'),
      supabase.from('chat_members').select('chat_id, user_id'),
    ]);
    setChats((c.data as ChatRow[]) ?? []);
    const map: Record<string, string[]> = {};
    ((m.data as { chat_id: string; user_id: string }[]) ?? []).forEach((r) => { (map[r.chat_id] ??= []).push(r.user_id); });
    setMembers(map);
  }, []);

  useEffect(() => {
    load();
    const ch = supabase
      .channel('chat-members')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_members' }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const titleOf = useCallback((c: ChatRow) => {
    if (c.kind === 'public') return 'Общий';
    if (c.title) return c.title;
    const names = (members[c.id] ?? []).filter((id) => id !== me).map((id) => nameOf(players, id));
    return names.join(', ') || 'Личный чат';
  }, [members, players, me]);

  const sorted = useMemo(() => [...chats].sort((a, b) => (a.kind === 'public' ? -1 : b.kind === 'public' ? 1 : 0)), [chats]);
  const current = chats.find((c) => c.id === active) ?? null;

  async function create() {
    setError('');
    if (picked.length === 0) { setError('Выберите хотя бы одного участника.'); return; }
    const c = await supabase.from('chats').insert({ kind: 'group', title: newTitle.trim() }).select('id').single();
    if (c.error) { setError(c.error.message); return; }
    const id = (c.data as { id: string }).id;
    const m = await supabase.from('chat_members').insert([me, ...picked].map((user_id) => ({ chat_id: id, user_id })));
    if (m.error) { setError(m.error.message); return; }
    setCreating(false); setPicked([]); setNewTitle('');
    await load();
    setActive(id);
  }

  if (!settings.chatEnabled) return <p className="text-vellum">Чаты отключены мастером.</p>;

  return (
    <div className="mx-auto h-[calc(100dvh-11.5rem)] max-w-4xl md:grid md:h-[calc(100dvh-12rem)] md:grid-cols-[15rem_1fr] md:gap-4">
      <aside className={`${active ? 'hidden md:block' : ''} min-h-0 space-y-2 overflow-y-auto`}>
        <div className="flex items-center gap-2">
          <h1 className="flex-1 text-2xl">{settings.navChat}</h1>
          <button className="btn btn-gold btn-sm" onClick={() => setCreating(true)}>+ Новый</button>
        </div>
        <ul className="space-y-2">
          {sorted.map((c) => (
            <li key={c.id}>
              <button onClick={() => setActive(c.id)} className={`panel flex w-full items-center gap-2 py-2 text-left ${active === c.id ? 'border-gold' : ''}`}>
                <span aria-hidden>{c.kind === 'public' ? '🏰' : '💬'}</span>
                <span className="truncate font-display text-parchment">{titleOf(c)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className={`${active ? 'flex' : 'hidden md:flex'} h-full min-h-0 flex-col`}>
        {current ? (
          <>
            <button className="btn btn-ghost btn-sm mb-2 self-start md:hidden" onClick={() => setActive(null)}>← Чаты</button>
            <div className="min-h-0 flex-1">
              <Conversation key={current.id} chat={current} title={titleOf(current)} onDeleted={() => { setActive(null); load(); }} />
            </div>
          </>
        ) : (
          <p className="hidden text-dust md:block">Выберите чат слева.</p>
        )}
      </section>

      {creating && (
        <Modal title="Новый чат" onClose={() => setCreating(false)}>
          <div className="space-y-3">
            <p className="text-sm text-vellum">Выберите, с кем хотите переписываться. Один человек — личный чат, несколько — групповой.</p>
            <PlayerPicker players={players.filter((p) => p.id !== me)} value={picked} onChange={setPicked} />
            <input className="input" maxLength={60} placeholder="Название (необязательно)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label="Название чата" />
            {settings.dmSeesAllChats && <p className="text-xs text-dust">Мастер может читать личные чаты игроков.</p>}
            {error && <p role="alert" className="text-blood-light">{error}</p>}
            <div className="flex gap-2">
              <button className="btn btn-gold" onClick={create}>Создать</button>
              <button className="btn btn-ghost" onClick={() => setCreating(false)}>Отмена</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
