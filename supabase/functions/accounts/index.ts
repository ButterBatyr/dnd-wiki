// Edge Function «accounts»: сброс пароля мастером и (запасной путь) регистрация по нику.
// Вставляется в Supabase → Edge Functions → Deploy a new function → имя: accounts.
// Выключите переключатель «Verify JWT» (функция сама проверяет, кто её вызывает).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Служебный домен для адресов игроков, входящих по нику (настоящих почт у них может не быть)
const INTERNAL_DOMAIN = 'dndwiki.invalid';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });
    const body = await req.json();

    // --- Регистрация по нику (доступна всем) ---
    if (body.action === 'register') {
      const nick = String(body.nickname ?? '').trim();
      const password = String(body.password ?? '');
      if (!/^[\p{L}\p{N} _.\-]{2,24}$/u.test(nick)) return json({ error: 'Ник: 2–24 символа, буквы, цифры, пробел, _ . -' });
      if (password.length < 6) return json({ error: 'Пароль: минимум 6 символов' });
      const { data: taken } = await admin.rpc('nick_available', { nick });
      if (taken === false) return json({ error: 'Этот ник уже занят' });
      const email = `${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}@${INTERNAL_DOMAIN}`;
      const { error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: nick, nick_login: 'true' },
      });
      if (error) return json({ error: error.message });
      return json({ email });
    }

    // --- Вход по нику для любых аккаунтов, в том числе старых с настоящей почтой ---
    if (body.action === 'login') {
      const bad = () => json({ error: 'Неверный ник или пароль.' });
      const nick = String(body.nickname ?? '');
      const password = String(body.password ?? '');
      const { data: key } = await admin.rpc('nick_key', { s: nick });
      if (!key) return bad();
      const { data: prof } = await admin.from('profiles').select('id').eq('nick_key', key).maybeSingle();
      if (!prof) return bad();
      const { data: au } = await admin.auth.admin.getUserById(prof.id);
      const email = au?.user?.email;
      if (!email) return bad();
      const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
        auth: { persistSession: false },
      });
      const { data: s, error } = await anon.auth.signInWithPassword({ email, password });
      if (error || !s.session) {
        const m = error?.message ?? '';
        return json({ error: m.toLowerCase().includes('not confirmed')
          ? 'Аккаунт не подтверждён. Попросите мастера сбросить вам пароль.'
          : 'Неверный ник или пароль.' });
      }
      return json({ access_token: s.session.access_token, refresh_token: s.session.refresh_token });
    }

    // --- Остальное только для мастера ---
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: 'Нужно войти' }, 401);
    const { data: prof } = await admin.from('profiles').select('role').eq('id', u.user.id).maybeSingle();
    if (prof?.role !== 'dm') return json({ error: 'Только для мастера' }, 403);

    if (body.action === 'reset_password') {
      const password = String(body.password ?? '');
      if (password.length < 6) return json({ error: 'Пароль: минимум 6 символов' }, 400);
      const { error } = await admin.auth.admin.updateUserById(String(body.user_id), { password, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    return json({ error: 'Неизвестное действие' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Ошибка' }, 500);
  }
});
