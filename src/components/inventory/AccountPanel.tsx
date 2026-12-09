import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { useSettings } from '../../lib/settings';
import { removeImage, uploadImage } from '../../lib/images';
import { compressImage, normNick } from '../../lib/util';

// Настройки своего аккаунта: ник, аватар, пароль, личный вид сайта
export default function AccountPanel() {
  const { session, profile, refreshProfile } = useAuth();
  const { prefs, setPrefs } = useSettings();
  const me = session!.user.id;
  const [nick, setNick] = useState(profile?.display_name ?? '');
  const [contact, setContact] = useState(profile?.contact_email ?? '');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const say = (ok: boolean, text: string) => setMsg({ ok, text });

  async function saveProfile() {
    const name = normNick(nick);
    if (!/^[\p{L}\p{N} _.\-]{2,24}$/u.test(name)) return say(false, 'Ник: 2–24 символа, буквы, цифры, пробел, _ . -');
    const { error } = await supabase.from('profiles').update({ display_name: name, contact_email: contact.trim() || null }).eq('id', me);
    if (error) return say(false, error.code === '23505' ? 'Этот ник уже занят.' : error.message);
    await refreshProfile();
    say(true, 'Сохранено.');
  }

  async function changePassword() {
    if (pw.length < 6) return say(false, 'Пароль: минимум 6 символов');
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return say(false, error.message);
    setPw('');
    say(true, 'Пароль изменён.');
  }

  async function uploadAvatar(file: File | null) {
    if (!file) return;
    try {
      const { blob, ext } = await compressImage(file, 320);
      const path = await uploadImage(blob, ext, 'avatars', me);
      const old = profile?.avatar_path;
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', me);
      if (error) throw error;
      if (old) await removeImage(old, 'avatars');
      await refreshProfile();
      say(true, 'Аватар обновлён.');
    } catch (err) {
      say(false, err instanceof Error ? err.message : 'Не удалось загрузить');
    }
  }

  return (
    <section className="panel space-y-4">
      <h2 className="text-xl">Мой аккаунт</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="an">Ник (по нему вы входите и пишете в чатах)</label>
          <input id="an" className="input" maxLength={24} value={nick} onChange={(e) => setNick(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ac">Почта для связи (видит только мастер)</label>
          <input id="ac" type="email" className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
        </div>
      </div>
      <button className="btn btn-gold btn-sm" onClick={saveProfile}>Сохранить ник и почту</button>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="av">Аватар</label>
          <input id="av" type="file" accept="image/*" className="block text-sm text-vellum" onChange={(e) => uploadAvatar(e.target.files?.[0] ?? null)} />
        </div>
        <div>
          <label className="label" htmlFor="np">Новый пароль</label>
          <div className="flex gap-2">
            <input id="np" type="password" autoComplete="new-password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button className="btn btn-ghost btn-sm" onClick={changePassword}>Сменить</button>
          </div>
        </div>
      </div>

      <div className="space-y-2 border-t-2 border-gold-dark/40 pt-3">
        <h3 className="text-base">Только для меня</h3>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={prefs.light} onChange={(e) => setPrefs({ ...prefs, light: e.target.checked })} />
          <span>Светлая тема</span>
        </label>
        <div className="flex items-center gap-2">
          <label className="text-sm text-vellum" htmlFor="sc">Размер текста</label>
          <select id="sc" className="input w-auto py-1" value={prefs.scale} onChange={(e) => setPrefs({ ...prefs, scale: e.target.value as typeof prefs.scale })}>
            <option value="">Как задал мастер</option>
            <option value="normal">Обычный</option>
            <option value="large">Крупный</option>
            <option value="xl">Очень крупный</option>
          </select>
        </div>
        <p className="text-xs text-dust">Эти настройки сохраняются только в этом браузере.</p>
      </div>
      {msg && <p role="status" className={msg.ok ? 'text-gold-light' : 'text-blood-light'}>{msg.text}</p>}
    </section>
  );
}
