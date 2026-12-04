import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSettings } from '../lib/settings';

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
    const id = login.trim();
    let email = id;
    if (!id.includes('@')) {
      const { data } = await supabase.rpc('login_email_for', { nick: id });
      if (!data) throw new Error('Такого ника нет. Проверьте написание или войдите по почте.');
      email = data as string;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message.includes('Invalid login') ? 'Неверный ник или пароль.' : error.message);
  }

  async function signUp() {
    const name = nick.trim();
    if (!NICK.test(name)) throw new Error('Ник: 2–24 символа, буквы, цифры, пробел, _ . -');
    const free = await supabase.rpc('nick_available', { nick: name });
    if (free.data === false) throw new Error('Этот ник уже занят. Выберите другой.');

    let email = `${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}@${INTERNAL_DOMAIN}`;
    let { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name, nick_login: 'true' } } });
    if (error && /email/i.test(error.message)) {
      // Запасной путь: Supabase не принял служебный адрес, регистрируем через серверную функцию
      const fn = await supabase.functions.invoke('accounts', { body: { action: 'register', nickname: name, password } });
      if (fn.error || (fn.data as { error?: string })?.error) {
        throw new Error((fn.data as { error?: string })?.error ?? 'Регистрация не настроена. Подробности в README (раздел про функцию accounts).');
      }
      email = (fn.data as { email: string }).email;
      const si = await supabase.auth.signInWithPassword({ email, password });
      if (si.error) throw si.error;
      data = { user: si.data.user, session: si.data.session };
      error = null;
    }
    if (error) throw error;
    if (!data?.session) throw new Error('В Supabase включено подтверждение почты. Выключите «Confirm email» (см. README), иначе вход по нику невозможен.');
    if (contact.trim() && data.user) {
      await supabase.from('profiles').update({ contact_email: contact.trim() }).eq('id', data.user.id);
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
