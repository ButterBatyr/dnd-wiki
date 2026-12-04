import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/settings';
import type { Item } from '../lib/types';
import ItemSlot from '../components/inventory/ItemSlot';
import ItemForm from '../components/inventory/ItemForm';
import Modal from '../components/Modal';

export default function Stash() {
  const { session, isDm, struckOut } = useAuth();
  const { settings } = useSettings();
  const me = session!.user.id;
  const [items, setItems] = useState<Item[]>([]);
  const [mine, setMine] = useState<Item[]>([]);
  const [open, setOpen] = useState<Item | null>(null);
  const [creating, setCreating] = useState(false);
  const [putting, setPutting] = useState(false);
  const [qty, setQty] = useState(1);
  const [pick, setPick] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const a = await supabase.from('inventory_items').select('*').is('owner_id', null).order('importance').order('name');
    setItems((a.data as Item[]) ?? []);
    const b = await supabase.from('inventory_items').select('*').eq('owner_id', me).gt('qty', 0).order('name');
    setMine((b.data as Item[]) ?? []);
  }, [me]);
  useEffect(() => { load(); }, [load]);

  const canEdit = (it: Item) => isDm || (!it.locked && !struckOut && it.created_by === me);
  const canMove = !struckOut || isDm;

  async function take(it: Item) {
    setError('');
    const { error: err } = await supabase.rpc('stash_take', { p_item: it.id, p_qty: Math.min(Math.max(1, qty), it.qty) });
    if (err) { setError(err.message); return; }
    setOpen(null); setQty(1); load();
  }
  async function put() {
    const it = mine.find((m) => m.id === pick);
    if (!it) return;
    setError('');
    const { error: err } = await supabase.rpc('stash_put', { p_item: it.id, p_qty: Math.min(Math.max(1, qty), it.qty) });
    if (err) { setError(err.message); return; }
    setPutting(false); setPick(''); setQty(1); load();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="title-rule flex-1 text-3xl">{settings.navStash}</h1>
        {canMove && <button className="btn btn-ghost btn-sm" onClick={() => { setPutting(true); setError(''); }}>Положить из моего инвентаря</button>}
        {(isDm || !struckOut) && <button className="btn btn-gold btn-sm" onClick={() => setCreating(true)}>Добавить предмет</button>}
      </div>
      <p className="text-vellum">Общие вещи отряда. Любой может положить сюда свой предмет и взять нужное.</p>
      {error && <p role="alert" className="text-blood-light">{error}</p>}
      {items.length === 0 ? <p className="text-dust">Склад пуст.</p> : (
        <div className="flex flex-wrap gap-2">{items.map((it) => <ItemSlot key={it.id} item={it} onClick={() => { setOpen(it); setQty(1); setError(''); }} />)}</div>
      )}

      {creating && <ItemForm ownerId={null} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />}
      {open && (canEdit(open) ? (
        <ItemForm item={open} ownerId={null} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }}
          extra={canMove && (
            <div className="flex items-center gap-2 border-t-2 border-gold-dark/40 pt-3">
              <input type="number" min={1} max={open.qty} className="input w-24" value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="Сколько взять" />
              <button type="button" className="btn btn-gold btn-sm" onClick={() => take(open)}>Взять себе</button>
            </div>
          )} />
      ) : (
        <ItemForm item={open} ownerId={null} readOnly onClose={() => setOpen(null)} onSaved={() => {}}
          extra={canMove && (
            <div className="flex items-center gap-2 border-t-2 border-gold-dark/40 pt-3">
              <input type="number" min={1} max={open.qty} className="input w-24" value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="Сколько взять" />
              <button className="btn btn-gold btn-sm" onClick={() => take(open)}>Взять себе</button>
            </div>
          )} />
      ))}
      {putting && (
        <Modal title="Положить на склад" onClose={() => setPutting(false)}>
          <div className="space-y-3">
            {mine.length === 0 ? <p className="text-dust">В вашем инвентаре нет предметов.</p> : (
              <>
                <select className="input" value={pick} onChange={(e) => { setPick(e.target.value); setQty(1); }} aria-label="Предмет">
                  <option value="">— выберите предмет —</option>
                  {mine.map((m) => <option key={m.id} value={m.id}>{m.name} (есть {m.qty})</option>)}
                </select>
                <input type="number" min={1} className="input w-28" value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="Сколько положить" />
                <button className="btn btn-gold" disabled={!pick} onClick={put}>Положить</button>
              </>
            )}
            {error && <p role="alert" className="text-blood-light">{error}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
