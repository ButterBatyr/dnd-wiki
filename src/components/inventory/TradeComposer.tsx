import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { Item, Player } from '../../lib/types';
import Modal from '../Modal';
import { itemIcon } from './ItemSlot';

type Picks = Record<string, number>;

function ItemPicker({ items, picks, onChange, empty }: { items: Item[]; picks: Picks; onChange: (p: Picks) => void; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-dust">{empty}</p>;
  return (
    <ul className="max-h-56 space-y-1 overflow-y-auto">
      {items.map((it) => {
        const on = it.id in picks;
        return (
          <li key={it.id} className="flex items-center gap-2">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={on} id={`t-${it.id}`}
              onChange={() => { const n = { ...picks }; if (on) delete n[it.id]; else n[it.id] = 1; onChange(n); }} />
            <label htmlFor={`t-${it.id}`} className="flex-1 truncate text-parchment">{itemIcon(it)} {it.name} <span className="text-dust">(есть {it.qty})</span></label>
            {on && (
              <input type="number" min={1} max={it.qty} value={picks[it.id]} aria-label={`Сколько: ${it.name}`} className="input w-20 py-1"
                onChange={(e) => onChange({ ...picks, [it.id]: Math.min(it.qty, Math.max(1, Number(e.target.value) || 1)) })} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Предложение обмена: что вы отдаёте и что просите взамен. Передача происходит только после согласия второго игрока.
export default function TradeComposer({ other, myItems, theirItems, onClose, onSent }: {
  other: Player; myItems: Item[]; theirItems: Item[]; onClose: () => void; onSent: () => void;
}) {
  const [give, setGive] = useState<Picks>({});
  const [want, setWant] = useState<Picks>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const total = Object.keys(give).length + Object.keys(want).length;

  async function send() {
    setBusy(true);
    setError('');
    const t = await supabase.from('trades').insert({ to_id: other.id, message: message.trim() || null }).select('id').single();
    if (t.error) { setBusy(false); setError(t.error.message); return; }
    const id = (t.data as { id: string }).id;
    const rows = [
      ...Object.entries(give).map(([item_id, qty]) => ({ trade_id: id, item_id, qty, side: 'give' })),
      ...Object.entries(want).map(([item_id, qty]) => ({ trade_id: id, item_id, qty, side: 'want' })),
    ];
    const ti = await supabase.from('trade_items').insert(rows);
    if (ti.error) {
      await supabase.from('trades').update({ status: 'cancelled' }).eq('id', id);
      setBusy(false);
      setError(ti.error.message);
      return;
    }
    setBusy(false);
    onSent();
  }

  return (
    <Modal title={`Обмен с ${other.display_name}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div>
          <h3 className="mb-1 text-base">Вы отдаёте</h3>
          <ItemPicker items={myItems} picks={give} onChange={setGive} empty="В вашем инвентаре пока нет предметов." />
        </div>
        <div>
          <h3 className="mb-1 text-base">Вы просите взамен (необязательно)</h3>
          <ItemPicker items={theirItems} picks={want} onChange={setWant} empty="Вам не открыто ни одного предмета этого игрока." />
        </div>
        <div>
          <label className="label" htmlFor="tm">Сообщение</label>
          <input id="tm" className="input" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        <p className="text-xs text-dust">Предметы перейдут только если {other.display_name} согласится. Пока обмен не принят, всё остаётся на местах.</p>
        {error && <p role="alert" className="text-blood-light">{error}</p>}
        <div className="flex gap-2">
          <button className="btn btn-gold" onClick={send} disabled={busy || total === 0}>Отправить предложение</button>
          <button className="btn btn-ghost" onClick={onClose}>Отмена</button>
        </div>
      </div>
    </Modal>
  );
}
