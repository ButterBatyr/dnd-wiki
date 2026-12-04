-- ============================================================
--  Обновление v4: вход по нику, видимость, профили и инвентарь,
--  страйки, обмены, склад, цели, журнал, карта, объявления,
--  несколько чатов, метки «новое».
--  Выполнить ЦЕЛИКОМ в НОВОЙ query (после update_v2 и update_v3).
--  Безопасно запускать повторно.
-- ============================================================

-- ---------- Профили: уникальные ники, аватар, вход по нику ----------
alter table public.profiles
  add column if not exists contact_email text,
  add column if not exists avatar_path text,
  add column if not exists bio text,
  add column if not exists login_email text;

update public.profiles set display_name = split_part(email, '@', 1)
  where display_name is null or trim(display_name) = '';

-- Одинаковые ники получают номер: «Даня», «Даня 2»
with d as (
  select id, row_number() over (partition by lower(display_name) order by created_at) rn
  from public.profiles
)
update public.profiles p set display_name = p.display_name || ' ' || d.rn
from d where p.id = d.id and d.rn > 1;

create unique index if not exists profiles_display_name_uq on public.profiles (lower(display_name));

create or replace function public.nick_available(nick text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where lower(display_name) = lower(trim(nick)));
$$;

-- Для входа по нику: возвращает ТОЛЬКО служебный адрес (настоящие почты не раскрываются)
create or replace function public.login_email_for(nick text)
returns text language sql stable security definer set search_path = public as $$
  select login_email from public.profiles where lower(display_name) = lower(trim(nick)) limit 1;
$$;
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
  if exists (select 1 from public.profiles where lower(display_name) = lower(nm)) then
    nm := nm || ' ' || substr(md5(random()::text), 1, 3);
  end if;
  insert into public.profiles (id, email, display_name, role, login_email)
  values (new.id, new.email, nm, new_role,
          case when (new.raw_user_meta_data->>'nick_login') = 'true' then new.email end);
  return new;
end;
$$;

-- Список игроков без почт (для выбора «кому показать», чатов, профилей)
create or replace view public.player_directory as
  select id, display_name, avatar_path, role, created_at from public.profiles;
grant select on public.player_directory to authenticated;

-- ---------- Страйки ----------
create table if not exists public.strikes (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null default '',
  given_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists strikes_player_idx on public.strikes (player_id);
alter table public.strikes enable row level security;
drop policy if exists "strikes: read own or dm" on public.strikes;
create policy "strikes: read own or dm" on public.strikes
  for select to authenticated using (player_id = auth.uid() or public.is_dm());
drop policy if exists "strikes: dm write" on public.strikes;
create policy "strikes: dm write" on public.strikes
  for all to authenticated using (public.is_dm()) with check (public.is_dm());

create or replace function public.strike_count(uid uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.strikes where player_id = uid;
$$;

-- Можно ли менять инвентарь: мастер всегда, игрок — пока у него меньше 3 страйков
create or replace function public.can_edit_inventory()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_dm() or public.strike_count(auth.uid()) < 3;
$$;

-- ---------- Видимость записей: «выбранным игрокам» ----------
alter table public.entries add column if not exists viewer_ids uuid[] not null default '{}';
alter table public.entries drop constraint if exists entries_status_check;
alter table public.entries add constraint entries_status_check
  check (status in ('released', 'unreleased', 'shared'));

drop policy if exists "entries: read released or dm" on public.entries;
create policy "entries: read released or dm" on public.entries
  for select to authenticated using (
    status = 'released'
    or public.is_dm()
    or (status = 'shared' and auth.uid() = any(viewer_ids))
  );

create or replace function public.entries_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'released' and (tg_op = 'INSERT' or old.status is distinct from 'released') then
    new.released_at := now();
  elsif new.status <> 'released' then
    new.released_at := null;
  end if;
  return new;
end;
$$;

drop policy if exists "images: read released or dm" on storage.objects;
create policy "images: read released or dm" on storage.objects
  for select to authenticated using (
    bucket_id = 'entry-images' and (
      public.is_dm() or exists (
        select 1 from public.entries e
        where e.image_path = storage.objects.name
          and (e.status = 'released' or (e.status = 'shared' and auth.uid() = any(e.viewer_ids)))
      )
    )
  );

-- Заявки: игрок выбирает, кто увидит будущую запись
alter table public.requests
  add column if not exists visibility text not null default 'all' check (visibility in ('all', 'selected', 'private')),
  add column if not exists share_with uuid[] not null default '{}';

-- ---------- Инвентарь игроков и общий склад ----------
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,          -- null = общий склад
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  icon text,
  qty int not null default 1 check (qty >= 0 and qty <= 1000000),
  importance text not null default 'ordinary' check (importance in ('key', 'ordinary')),
  condition text,
  status text,
  visibility text not null default 'all' check (visibility in ('all', 'selected', 'private')),
  viewer_ids uuid[] not null default '{}',
  locked boolean not null default false,                                   -- true = добавил мастер, игрок не меняет
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inventory_owner_idx on public.inventory_items (owner_id);
alter table public.inventory_items enable row level security;

drop policy if exists "items: read" on public.inventory_items;
create policy "items: read" on public.inventory_items
  for select to authenticated using (
    public.is_dm()
    or owner_id = auth.uid()
    or owner_id is null
    or visibility = 'all'
    or (visibility = 'selected' and auth.uid() = any(viewer_ids))
  );
drop policy if exists "items: dm write" on public.inventory_items;
create policy "items: dm write" on public.inventory_items
  for all to authenticated using (public.is_dm()) with check (public.is_dm());
drop policy if exists "items: player insert" on public.inventory_items;
create policy "items: player insert" on public.inventory_items
  for insert to authenticated with check (
    created_by = auth.uid() and locked = false
    and (owner_id = auth.uid() or owner_id is null)
    and public.can_edit_inventory()
  );
drop policy if exists "items: player update" on public.inventory_items;
create policy "items: player update" on public.inventory_items
  for update to authenticated
  using (not locked and public.can_edit_inventory()
         and (owner_id = auth.uid() or (owner_id is null and created_by = auth.uid())))
  with check (not locked and (owner_id = auth.uid() or owner_id is null));
drop policy if exists "items: player delete" on public.inventory_items;
create policy "items: player delete" on public.inventory_items
  for delete to authenticated using (
    not locked and public.can_edit_inventory()
    and (owner_id = auth.uid() or (owner_id is null and created_by = auth.uid()))
  );

-- Игрок не может сменить владельца, автора и снять блокировку мастера
create or replace function public.inventory_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_dm() or current_setting('app.bypass_guard', true) = '1' then
    return new;
  end if;
  new.owner_id := old.owner_id;
  new.created_by := old.created_by;
  new.locked := old.locked;
  return new;
end;
$$;
drop trigger if exists inventory_guard_trg on public.inventory_items;
create trigger inventory_guard_trg before update on public.inventory_items
  for each row execute function public.inventory_guard();

-- Внутренняя передача части или всей стопки предмета
create or replace function public.transfer_qty(p_item uuid, p_new_owner uuid, p_qty int)
returns void language plpgsql security definer set search_path = public as $$
declare
  it public.inventory_items;
  vis text;
begin
  perform set_config('app.bypass_guard', '1', true);
  select * into it from public.inventory_items where id = p_item for update;
  if not found then raise exception 'Предмет не найден'; end if;
  if p_qty < 1 or p_qty > it.qty then
    raise exception 'Недостаточно количества у предмета «%»', it.name;
  end if;
  vis := case when it.visibility = 'all' then 'all' else 'private' end;
  if p_qty = it.qty then
    update public.inventory_items
      set owner_id = p_new_owner, visibility = vis, viewer_ids = '{}'
      where id = p_item;
  else
    update public.inventory_items set qty = qty - p_qty where id = p_item;
    insert into public.inventory_items
      (owner_id, created_by, name, description, icon, qty, importance, condition, status, visibility, viewer_ids, locked)
    values
      (p_new_owner, it.created_by, it.name, it.description, it.icon, p_qty, it.importance, it.condition, it.status, vis, '{}', it.locked);
  end if;
  perform set_config('app.bypass_guard', '', true);
end;
$$;
revoke all on function public.transfer_qty(uuid, uuid, int) from public, anon, authenticated;

create or replace function public.stash_take(p_item uuid, p_qty int)
returns void language plpgsql security definer set search_path = public as $$
declare it public.inventory_items;
begin
  if not public.can_edit_inventory() then raise exception 'У вас нет права менять инвентарь'; end if;
  select * into it from public.inventory_items where id = p_item;
  if not found or it.owner_id is not null then raise exception 'Это не предмет общего склада'; end if;
  perform public.transfer_qty(p_item, auth.uid(), p_qty);
end;
$$;

create or replace function public.stash_put(p_item uuid, p_qty int)
returns void language plpgsql security definer set search_path = public as $$
declare it public.inventory_items;
begin
  if not public.can_edit_inventory() then raise exception 'У вас нет права менять инвентарь'; end if;
  select * into it from public.inventory_items where id = p_item;
  if not found or it.owner_id is distinct from auth.uid() then raise exception 'Это не ваш предмет'; end if;
  perform public.transfer_qty(p_item, null, p_qty);
end;
$$;
grant execute on function public.stash_take(uuid, int) to authenticated;
grant execute on function public.stash_put(uuid, int) to authenticated;

-- ---------- Обмены («контракты») ----------
create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  to_id uuid not null references public.profiles(id) on delete cascade,
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (from_id <> to_id)
);
create table if not exists public.trade_items (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.trades(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  qty int not null check (qty >= 1),
  side text not null check (side in ('give', 'want'))      -- give: отдаёт автор, want: просит у адресата
);
create index if not exists trades_from_idx on public.trades (from_id);
create index if not exists trades_to_idx on public.trades (to_id);
alter table public.trades enable row level security;
alter table public.trade_items enable row level security;

drop policy if exists "trades: read" on public.trades;
create policy "trades: read" on public.trades
  for select to authenticated using (from_id = auth.uid() or to_id = auth.uid() or public.is_dm());
drop policy if exists "trades: insert" on public.trades;
create policy "trades: insert" on public.trades
  for insert to authenticated
  with check (from_id = auth.uid() and status = 'pending' and public.can_edit_inventory());
drop policy if exists "trades: cancel or decline" on public.trades;
create policy "trades: cancel or decline" on public.trades
  for update to authenticated
  using (status = 'pending' and (from_id = auth.uid() or to_id = auth.uid()))
  with check (status in ('cancelled', 'declined'));
drop policy if exists "trades: dm delete" on public.trades;
create policy "trades: dm delete" on public.trades
  for delete to authenticated using (public.is_dm());

drop policy if exists "trade items: read" on public.trade_items;
create policy "trade items: read" on public.trade_items
  for select to authenticated using (
    exists (select 1 from public.trades t where t.id = trade_items.trade_id)
  );
drop policy if exists "trade items: insert" on public.trade_items;
create policy "trade items: insert" on public.trade_items
  for insert to authenticated with check (
    exists (select 1 from public.trades t
            where t.id = trade_items.trade_id and t.from_id = auth.uid() and t.status = 'pending')
    and exists (select 1 from public.inventory_items i
                where i.id = trade_items.item_id and (
                  (trade_items.side = 'give' and i.owner_id = auth.uid())
                  or (trade_items.side = 'want' and i.owner_id = (select t2.to_id from public.trades t2 where t2.id = trade_items.trade_id))
                ))
  );

create or replace function public.accept_trade(p_trade uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t public.trades;
  ti public.trade_items;
  it public.inventory_items;
begin
  select * into t from public.trades where id = p_trade for update;
  if not found or t.to_id <> auth.uid() or t.status <> 'pending' then
    raise exception 'Этот обмен недоступен';
  end if;
  if public.strike_count(t.to_id) >= 3 or public.strike_count(t.from_id) >= 3 then
    raise exception 'Один из участников не может менять инвентарь';
  end if;
  -- сначала проверяем всё, потом передаём
  for ti in select * from public.trade_items where trade_id = p_trade loop
    select * into it from public.inventory_items where id = ti.item_id;
    if not found then raise exception 'Один из предметов уже не существует'; end if;
    if ti.side = 'give' and it.owner_id is distinct from t.from_id then raise exception 'Предмет «%» больше не у отправителя', it.name; end if;
    if ti.side = 'want' and it.owner_id is distinct from t.to_id then raise exception 'Предмет «%» больше не у вас', it.name; end if;
    if it.qty < ti.qty then raise exception 'Не хватает количества у предмета «%»', it.name; end if;
  end loop;
  for ti in select * from public.trade_items where trade_id = p_trade loop
    perform public.transfer_qty(ti.item_id, case when ti.side = 'give' then t.to_id else t.from_id end, ti.qty);
  end loop;
  update public.trades set status = 'accepted', resolved_at = now() where id = p_trade;
end;
$$;
grant execute on function public.accept_trade(uuid) to authenticated;

-- ---------- Связи профиля с записями ----------
create table if not exists public.profile_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_id uuid not null references public.entries(id) on delete cascade,
  label text,
  created_at timestamptz not null default now(),
  unique (user_id, entry_id)
);
alter table public.profile_links enable row level security;
drop policy if exists "profile links: read" on public.profile_links;
create policy "profile links: read" on public.profile_links
  for select to authenticated using (
    exists (select 1 from public.entries e where e.id = profile_links.entry_id)
  );
drop policy if exists "profile links: dm write" on public.profile_links;
create policy "profile links: dm write" on public.profile_links
  for all to authenticated using (public.is_dm()) with check (public.is_dm());

-- ---------- Цели ----------
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,           -- null = цель всего отряда
  kind text not null default 'main' check (kind in ('main', 'side')),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 3000),
  status text not null default 'active' check (status in ('active', 'done', 'failed')),
  visibility text not null default 'all' check (visibility in ('all', 'private')),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.goals enable row level security;
drop policy if exists "goals: read" on public.goals;
create policy "goals: read" on public.goals
  for select to authenticated using (
    public.is_dm() or owner_id is null or owner_id = auth.uid() or visibility = 'all'
  );
drop policy if exists "goals: dm write" on public.goals;
create policy "goals: dm write" on public.goals
  for all to authenticated using (public.is_dm()) with check (public.is_dm());
drop policy if exists "goals: player insert" on public.goals;
create policy "goals: player insert" on public.goals
  for insert to authenticated with check (owner_id = auth.uid() and created_by = auth.uid());
drop policy if exists "goals: player update" on public.goals;
create policy "goals: player update" on public.goals
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "goals: player delete" on public.goals;
create policy "goals: player delete" on public.goals
  for delete to authenticated using (owner_id = auth.uid());

-- ---------- Журнал сессий ----------
create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  number int,
  title text not null,
  played_on date,
  body text not null default '',
  status text not null default 'unreleased' check (status in ('released', 'unreleased')),
  released_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.journal_entries enable row level security;
drop policy if exists "journal: read" on public.journal_entries;
create policy "journal: read" on public.journal_entries
  for select to authenticated using (status = 'released' or public.is_dm());
drop policy if exists "journal: dm write" on public.journal_entries;
create policy "journal: dm write" on public.journal_entries
  for all to authenticated using (public.is_dm()) with check (public.is_dm());

-- ---------- Метки «новое» ----------
create table if not exists public.seen_marks (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  kind text not null,
  ref_id uuid not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, kind, ref_id)
);
alter table public.seen_marks enable row level security;
drop policy if exists "seen: own read" on public.seen_marks;
create policy "seen: own read" on public.seen_marks
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "seen: own insert" on public.seen_marks;
create policy "seen: own insert" on public.seen_marks
  for insert to authenticated with check (user_id = auth.uid());

-- Всё, что открыто сейчас, для текущих игроков не считается новым
insert into public.seen_marks (user_id, kind, ref_id)
  select p.id, 'entry', e.id from public.profiles p cross join public.entries e
  where e.status = 'released'
on conflict do nothing;

-- ---------- Карта ----------
create table if not exists public.maps (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  image_path text not null,
  status text not null default 'unreleased' check (status in ('released', 'unreleased')),
  created_at timestamptz not null default now()
);
create table if not exists public.map_pins (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.maps(id) on delete cascade,
  x numeric not null check (x between 0 and 100),
  y numeric not null check (y between 0 and 100),
  label text not null,
  note text,
  entry_id uuid references public.entries(id) on delete set null,
  status text not null default 'released' check (status in ('released', 'unreleased')),
  created_at timestamptz not null default now()
);
alter table public.maps enable row level security;
alter table public.map_pins enable row level security;
drop policy if exists "maps: read" on public.maps;
create policy "maps: read" on public.maps
  for select to authenticated using (status = 'released' or public.is_dm());
drop policy if exists "maps: dm write" on public.maps;
create policy "maps: dm write" on public.maps
  for all to authenticated using (public.is_dm()) with check (public.is_dm());
drop policy if exists "pins: read" on public.map_pins;
create policy "pins: read" on public.map_pins
  for select to authenticated using (
    public.is_dm() or (status = 'released' and exists (select 1 from public.maps m where m.id = map_pins.map_id))
  );
drop policy if exists "pins: dm write" on public.map_pins;
create policy "pins: dm write" on public.map_pins
  for all to authenticated using (public.is_dm()) with check (public.is_dm());

-- ---------- Объявления поверх экрана ----------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text,
  body text not null,
  target_all boolean not null default true,
  target_ids uuid[] not null default '{}',
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  primary key (announcement_id, user_id)
);
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
drop policy if exists "announcements: read" on public.announcements;
create policy "announcements: read" on public.announcements
  for select to authenticated using (public.is_dm() or target_all or auth.uid() = any(target_ids));
drop policy if exists "announcements: dm write" on public.announcements;
create policy "announcements: dm write" on public.announcements
  for all to authenticated using (public.is_dm()) with check (public.is_dm());
drop policy if exists "reads: own read" on public.announcement_reads;
create policy "reads: own read" on public.announcement_reads
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "reads: own insert" on public.announcement_reads;
create policy "reads: own insert" on public.announcement_reads
  for insert to authenticated with check (user_id = auth.uid());

-- ---------- Несколько чатов ----------
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'group' check (kind in ('public', 'group')),
  title text not null default '',
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.chat_members (
  chat_id uuid not null references public.chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (chat_id, user_id)
);
insert into public.chats (id, kind, title)
  values ('00000000-0000-0000-0000-000000000001', 'public', 'Общий')
  on conflict (id) do nothing;

alter table public.messages
  add column if not exists chat_id uuid not null default '00000000-0000-0000-0000-000000000001'
    references public.chats(id) on delete cascade,
  add column if not exists kind text not null default 'text' check (kind in ('text', 'roll'));
create index if not exists messages_chat_idx on public.messages (chat_id, created_at desc);

create or replace function public.is_chat_member(p_chat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_members where chat_id = p_chat and user_id = auth.uid());
$$;
create or replace function public.dm_sees_all_chats()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'dmSeesAllChats')::boolean from public.site_settings where id = 1), false);
$$;
create or replace function public.can_read_chat(p_chat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.chats c
    where c.id = p_chat and (
      c.kind = 'public'
      or public.is_chat_member(p_chat)
      or (public.is_dm() and public.dm_sees_all_chats())
    )
  );
$$;

alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
drop policy if exists "chats: read" on public.chats;
create policy "chats: read" on public.chats
  for select to authenticated using (created_by = auth.uid() or public.can_read_chat(id));
drop policy if exists "chats: insert" on public.chats;
create policy "chats: insert" on public.chats
  for insert to authenticated with check (created_by = auth.uid() and kind = 'group');
drop policy if exists "chats: delete" on public.chats;
create policy "chats: delete" on public.chats
  for delete to authenticated using (public.is_dm() or created_by = auth.uid());
drop policy if exists "chat members: read" on public.chat_members;
create policy "chat members: read" on public.chat_members
  for select to authenticated using (public.can_read_chat(chat_id) or user_id = auth.uid());
drop policy if exists "chat members: insert" on public.chat_members;
create policy "chat members: insert" on public.chat_members
  for insert to authenticated with check (
    public.is_dm()
    or exists (select 1 from public.chats c where c.id = chat_members.chat_id and c.created_by = auth.uid())
  );

drop policy if exists "messages: read" on public.messages;
create policy "messages: read" on public.messages
  for select to authenticated using (public.can_read_chat(chat_id));
drop policy if exists "messages: insert" on public.messages;
create policy "messages: insert" on public.messages
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (public.is_chat_member(chat_id) or exists (select 1 from public.chats c where c.id = chat_id and c.kind = 'public'))
    and (public.is_dm() or public.chat_open())
  );

-- ---------- Хранилища: аватары, карты, картинки сайта ----------
insert into storage.buckets (id, name, public) values
  ('avatars', 'avatars', false),
  ('maps', 'maps', false),
  ('site-assets', 'site-assets', true)
on conflict (id) do nothing;

drop policy if exists "avatars: read" on storage.objects;
create policy "avatars: read" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');
drop policy if exists "avatars: insert own" on storage.objects;
create policy "avatars: insert own" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_dm())
  );
drop policy if exists "avatars: update own" on storage.objects;
create policy "avatars: update own" on storage.objects
  for update to authenticated using (
    bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_dm())
  );
drop policy if exists "avatars: delete own" on storage.objects;
create policy "avatars: delete own" on storage.objects
  for delete to authenticated using (
    bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_dm())
  );

drop policy if exists "maps: read files" on storage.objects;
create policy "maps: read files" on storage.objects
  for select to authenticated using (
    bucket_id = 'maps' and (
      public.is_dm() or exists (select 1 from public.maps m where m.image_path = storage.objects.name and m.status = 'released')
    )
  );
drop policy if exists "maps: dm insert" on storage.objects;
create policy "maps: dm insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'maps' and public.is_dm());
drop policy if exists "maps: dm update" on storage.objects;
create policy "maps: dm update" on storage.objects
  for update to authenticated using (bucket_id = 'maps' and public.is_dm());
drop policy if exists "maps: dm delete" on storage.objects;
create policy "maps: dm delete" on storage.objects
  for delete to authenticated using (bucket_id = 'maps' and public.is_dm());

drop policy if exists "site assets: dm insert" on storage.objects;
create policy "site assets: dm insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'site-assets' and public.is_dm());
drop policy if exists "site assets: dm update" on storage.objects;
create policy "site assets: dm update" on storage.objects
  for update to authenticated using (bucket_id = 'site-assets' and public.is_dm());
drop policy if exists "site assets: dm delete" on storage.objects;
create policy "site assets: dm delete" on storage.objects
  for delete to authenticated using (bucket_id = 'site-assets' and public.is_dm());

-- ---------- Живые обновления ----------
do $$
begin
  begin alter publication supabase_realtime add table public.announcements; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.chat_members; exception when duplicate_object then null; end;
end $$;
