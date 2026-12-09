-- ============================================================
--  Исправление входа: ники без учёта регистра (в т.ч. кириллица),
--  подтверждение служебных адресов, вход для старых аккаунтов.
--  Выполнить ЦЕЛИКОМ в НОВОЙ query (после update_v4.sql).
--  Безопасно запускать повторно.
-- ============================================================

-- Ключ ника: без регистра (кириллица и казахские буквы), ё = е, лишние пробелы убраны
create or replace function public.nick_key(s text)
returns text language sql immutable as $$
  select btrim(regexp_replace(
    replace(lower(translate(normalize(coalesce(s, ''), NFC),
      'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯІЇЄҐӘҒҚҢӨҰҮҺ', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюяіїєґәғқңөұүһ')), 'ё', 'е'),
    '\s+', ' ', 'g'));
$$;

drop index if exists public.profiles_display_name_uq;
alter table public.profiles add column if not exists nick_key text;
update public.profiles set nick_key = public.nick_key(display_name);

-- Если после нормализации ники совпали, добавляем номер: «Даня», «Даня 2»
with d as (
  select id, row_number() over (partition by nick_key order by created_at) rn from public.profiles
)
update public.profiles p
  set display_name = p.display_name || ' ' || d.rn,
      nick_key = public.nick_key(p.display_name || ' ' || d.rn)
from d where p.id = d.id and d.rn > 1;

alter table public.profiles alter column nick_key set not null;
create unique index if not exists profiles_nick_key_uq on public.profiles (nick_key);

create or replace function public.profiles_set_nick_key()
returns trigger language plpgsql as $$
begin
  new.nick_key := public.nick_key(new.display_name);
  return new;
end;
$$;
drop trigger if exists profiles_nick_key_trg on public.profiles;
create trigger profiles_nick_key_trg
  before insert or update on public.profiles
  for each row execute function public.profiles_set_nick_key();

create or replace function public.nick_available(nick text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where nick_key = public.nick_key(nick));
$$;

create or replace function public.login_email_for(nick text)
returns text language sql stable security definer set search_path = public as $$
  select login_email from public.profiles where nick_key = public.nick_key(nick) limit 1;
$$;
grant execute on function public.nick_key(text) to anon, authenticated;
grant execute on function public.nick_available(text) to anon, authenticated;
grant execute on function public.login_email_for(text) to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  new_role text := 'player';
  nm text;
begin
  perform pg_advisory_xact_lock(7001);
  if not exists (select 1 from public.profiles)
     or exists (select 1 from public.dm_emails where lower(email) = lower(new.email)) then
    new_role := 'dm';
  end if;
  nm := coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1));
  if exists (select 1 from public.profiles where nick_key = public.nick_key(nm)) then
    nm := nm || ' ' || substr(md5(random()::text), 1, 3);
  end if;
  insert into public.profiles (id, email, display_name, role, login_email)
  values (new.id, new.email, nm, new_role,
          case when (new.raw_user_meta_data->>'nick_login') = 'true' then new.email end);
  return new;
end;
$$;

-- Игроки, которые регистрировались при включённом «Confirm email», зависли без подтверждения.
-- Подтверждаем служебные адреса, чтобы они могли войти.
update auth.users set email_confirmed_at = now()
  where email like '%@dndwiki.invalid' and email_confirmed_at is null;
