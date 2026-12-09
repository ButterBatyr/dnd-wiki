import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSettings } from '../lib/settings';
import { normNick } from '../lib/util';

type Mode = 'signin' | 'signup';
const NICK = /^[\p{L}\p{N} _.\-]{2,24}$/u;
const INTERNAL_DOMAIN = 'dndwiki.invalid';

export default function Login() {
  const { settings } = useSettings();
  const [mode, setMode] = useState<Mode>('signin');
  const [login, setLogin] = useState('');
  const [nick, setNick] = useState('');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function signIn() {
    const id = normNick(login);
    const fail = (m: string) => (m.toLowerCase().includes('not confirmed')
      ? 'Аккаунт не подтверждён. Попросите мастера сбросить вам пароль, после этого вход заработает.'
      : m.includes('Invalid login') ? 'Неверный ник или пароль.' : m);

    if (id.includes('@')) {
      const { error } = await supabase.auth.signInWithPassword({ email: id, password });
      if (error) throw new Error(fail(error.message));
      return;
    }
    // 1) обычный путь: служебный адрес по нику
    const { data: email } = await supabase.rpc('login_email_for', { nick: id });
    if (email) {
      const { error } = await supabase.auth.signInWithPassword({ email: email as string, password });
      if (error) throw new Error(fail(error.message));
      return;
    }
    // 2) старые аккаунты с настоящей почтой: вход по нику через серверную функцию
    const fn = await supabase.functions.invoke('accounts', { body: { action: 'login', nickname: id, password } });
    const out = fn.data as { access_token?: string; refresh_token?: string; error?: string } | null;
    if (out?.access_token && out.refresh_token) {
      const { error } = await supabase.auth.setSession({ access_token: out.access_token, refresh_token: out.refresh_token });
      if (error) throw error;
      return;
    }
    throw new Error(out?.error ?? 'Неверный ник или пароль. Если вы регистрировались раньше по почте, войдите по почте.');
  }

  async function signUp() {
    const name = normNick(nick);
    if (!NICK.test(name)) throw new Error('Ник: 2–24 символа, буквы, цифры, пробел, _ . -');
    const free = await supabase.rpc('nick_available', { nick: name });
    if (free.data === false) throw new Error('Этот ник уже занят. Выберите другой.');

    // Основной путь: серверная функция создаёт уже подтверждённый аккаунт
    const fn = await supabase.functions.invoke('accounts', { body: { action: 'register', nickname: name, password } });
    const out = fn.data as { email?: string; error?: string } | null;
    if (out?.error) throw new Error(out.error);

    let userId: string | undefined;
    if (!fn.error && out?.email) {
      const si = await supabase.auth.signInWithPassword({ email: out.email, password });
      if (si.error) throw si.error;
      userId = si.data.user?.id;
    } else {
      // Функция не развёрнута: обычная регистрация (в Supabase должно быть выключено «Confirm email»)
      const email = `${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}@${INTERNAL_DOMAIN}`;
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name, nick_login: 'true' } } });
      if (error) throw error;
      if (!data.session) throw new Error('В Supabase включено подтверждение почты. Выключите «Confirm email» или разверните функцию accounts (см. README).');
      userId = data.user?.id;
    }
    if (contact.trim() && userId) {
      await supabase.from('profiles').update({ contact_email: contact.trim() }).eq('id', userId);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'signin') await signIn();
      else await signUp();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Что-то пошло не так' });
    } finally {
      setBusy(false);
    }
  }

  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => { setMode(m); setMsg(null); }}
      className={`flex-1 border-b-4 py-2 font-display ${mode === m ? 'border-gold text-gold-light' : 'border-transparent text-dust'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <h1 className="title-rule text-4xl">{settings.siteName}</h1>
      <p className="mt-2 text-vellum">Войдите, чтобы открыть записи кампании.</p>
      <div className="frame mt-6 p-5">
        <div className="mb-4 flex">
          {tab('signin', 'Вход')}
          {tab('signup', 'Регистрация')}
        </div>
        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' ? (
            <>
              <div>
                <label className="label" htmlFor="nick">Ник (его увидят другие игроки, по нему вы будете входить)</label>
                <input id="nick" required maxLength={24} autoComplete="username" className="input" value={nick} onChange={(e) => setNick(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="contact">Почта для связи (необязательно, её видит только мастер)</label>
                <input id="contact" type="email" autoComplete="email" className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
              </div>
            </>
          ) : (
            <div>
              <label className="label" htmlFor="login">Ник или почта</label>
              <input id="login" required autoComplete="username" className="input" value={login} onChange={(e) => setLogin(e.target.value)} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="pw">Пароль</label>
            <input id="pw" type="password" required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn btn-gold w-full" disabled={busy}>{mode === 'signin' ? 'Войти' : 'Создать аккаунт'}</button>
          {msg && <p role="status" className={msg.ok ? 'text-gold-light' : 'text-blood-light'}>{msg.text}</p>}
          {mode === 'signin' && <p className="text-xs text-dust">Забыли пароль? Напишите мастеру, он задаст вам временный.</p>}
        </form>
      </div>
    </div>
  );
}
