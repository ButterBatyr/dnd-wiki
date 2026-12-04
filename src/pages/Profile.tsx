import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Avatar, usePlayers } from '../lib/players';
import type { Item } from '../lib/types';
import ItemSlot from '../components/inventory/ItemSlot';
import ItemForm from '../components/inventory/ItemForm';
import TradeComposer from '../components/inventory/TradeComposer';
import TradesPanel from '../components/inventory/TradesPanel';
import AccountPanel from '../components/inventory/AccountPanel';
import StrikePanel from '../components/inventory/StrikePanel';
import ProfileLinks from '../components/inventory/ProfileLinks';

export default function Profile() {
  const { id } = useParams();
  const { session, isDm, struckOut, profile, refreshProfile } = useAuth();
  const players = usePlayers();
  const me = session!.user.id;
  const userId = id ?? me;
  const own = userId === me;
  const person = players.find((p) => p.id === userId);

  const [items, setItems] = useState<Item[]>([]);
  const [myItems, setMyItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<Item | null>(null);
  const [creating, setCreating] = useState(false);
  const [trading, setTrading] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase.from('inventory_items').select('*').eq('owner_id', userId).order('importance').order('name');
    setItems((data as Item[]) ?? []);
    if (!own) {
      const mine = await supabase.from('inventory_items').select('*').eq('owner_id', me).gt('qty', 0).order('name');
      setMyItems((mine.data as Item[]) ?? []);
    }
    setLoading(false);
  }, [userId, own, me]);
  useEffect(() => { load(); }, [load]);

  const canEdit = (it: Item) => isDm || (own && !it.locked && !struckOut);
  const key = items.filter((i) => i.importance === 'key');
  const ordinary = items.filter((i) => i.importance === 'ordinary');
  const afterSave = () => { setOpen(null); setCreating(false); load(); };

  const grid = (list: Item[]) => (
    <div className="flex flex-wrap gap-2">
      {list.map((it) => <ItemSlot key={it.id} item={it} onClick={() => setOpen(it)} />)}
    </div>
  );

  if (!person && !loading && !own) return <p className="text-vellum">Игрок не найден. <Link to="/players">К списку игроков</Link></p>;
  const name = person?.display_name ?? profile?.display_name ?? '…';

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="frame flex items-center gap-4 p-4">
        <Avatar path={person?.avatar_path ?? profile?.avatar_path ?? null} name={name} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-3xl">{name}</h1>
          <p className="text-sm text-dust">{person?.role === 'dm' ? 'Мастер' : own ? 'Это ваш профиль' : 'Профиль игрока'}</p>
        </div>
        {!own && !isDm && person?.role !== 'dm' && (
          <button className="btn btn-gold btn-sm shrink-0" onClick={() => setTrading(true)}>Предложить обмен</button>
        )}
      </header>

      {struckOut && own && (
        <p className="border-2 border-blood bg-blood/20 p-3 text-parchment">Вы получили 3 страйка и не можете добавлять и менять предметы. Если это ошибка, поговорите с мастером.</p>
      )}

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="title-rule flex-1 text-2xl">Инвентарь</h2>
          {(isDm || (own && !struckOut)) && (
            <button className="btn btn-gold btn-sm" onClick={() => setCreating(true)}>{isDm && !own ? 'Выдать предмет' : 'Добавить предмет'}</button>
          )}
        </div>
        {loading && <p className="text-dust">Открываем рюкзак…</p>}
        {!loading && items.length === 0 && <p className="text-dust">{own ? 'В инвентаре пока пусто.' : 'Здесь нет предметов, которые вам открыты.'}</p>}
        {key.length > 0 && <div className="space-y-2"><h3 className="text-sm text-vellum">Важные</h3>{grid(key)}</div>}
        {ordinary.length > 0 && <div className="space-y-2"><h3 className="text-sm text-vellum">Обычные</h3>{grid(ordinary)}</div>}
      </section>

      <ProfileLinks userId={userId} />
      <StrikePanel playerId={userId} onChanged={own ? refreshProfile : undefined} />
      {own && <TradesPanel me={me} onChanged={load} />}
      {own && <AccountPanel />}

      {creating && <ItemForm ownerId={userId} onClose={() => setCreating(false)} onSaved={afterSave} />}
      {open && <ItemForm item={open} ownerId={userId} readOnly={!canEdit(open)} onClose={() => setOpen(null)} onSaved={afterSave} />}
      {trading && person && (
        <TradeComposer other={person} myItems={myItems} theirItems={items} onClose={() => setTrading(false)} onSent={() => setTrading(false)} />
      )}
    </div>
  );
}
