import { useState, type FormEvent, type ReactNode } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { useSettings } from '../../lib/settings';
import { usePlayers } from '../../lib/players';
import type { Item, Visibility } from '../../lib/types';
import Modal from '../Modal';
import { VisibilityPicker } from '../PlayerPicker';
import { itemIcon } from './ItemSlot';

const ICONS = ['🏹', '⚔️', '🛡️', '🧪', '📜', '💰', '🗝️', '🔮', '🪄', '🍖', '🎒', '🧭', '💎', '🕯️', '🪓', '🪙'];

interface Props {
  item?: Item;
  ownerId: string | null; // null = общий склад
  onClose: () => void;
  onSaved: () => void;
  readOnly?: boolean;
  extra?: ReactNode;
}

export default function ItemForm({ item, ownerId, onClose, onSaved, readOnly = false, extra }: Props) {
  const { session, isDm } = useAuth();
  const { settings } = useSettings();
  const players = usePlayers();
  const me = session!.user.id;
  const creating = !item;
  const [ack, setAck] = useState(!creating || isDm);
  const [understood, setUnderstood] = useState(false);

  const [icon, setIcon] = useState(item?.icon ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [qty, setQty] = useState(item?.qty ?? 1);
  const [importance, setImportance] = useState<Item['importance']>(item?.importance ?? 'ordinary');
  const [condition, setCondition] = useState(item?.condition ?? '');
  const [status, setStatus] = useState(item?.status ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [visibility, setVisibility] = useState<Visibility>(item?.visibility ?? 'all');
  const [viewers, setViewers] = useState<string[]>(item?.viewer_ids ?? []);
  const [locked, setLocked] = useState(item?.locked ?? (isDm && ownerId !== null && ownerId !== me));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const title = readOnly ? item!.name : creating ? 'Новый предмет' : 'Предмет';

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const row = {
      name: name.trim(),
      icon: icon.trim() || null,
      qty: Math.max(0, Math.floor(qty)),
      importance,
      condition: condition.trim() || null,
      status: status.trim() || null,
      description: description.trim(),
      visibility: ownerId ? visibility : 'all',
      viewer_ids: ownerId && visibility === 'selected' ? viewers : [],
    };
    const res = creating
      ? await supabase.from('inventory_items').insert({ ...row, owner_id: ownerId, locked: isDm ? locked : false })
      : await supabase.from('inventory_items').update(isDm ? { ...row, locked } : row).eq('id', item!.id);
    setBusy(false);
    if (res.error) {
      setError(res.error.message.includes('row-level security')
        ? 'Не удалось сохранить: возможно, у вас нет права менять инвентарь (страйки) или предмет заблокирован мастером.'
        : res.error.message);
      return;
    }
    onSaved();
  }

  async function remove() {
    if (!item || !window.confirm(`Удалить «${item.name}»?`)) return;
    const { error: err } = await supabase.from('inventory_items').delete().eq('id', item.id);
    if (err) setError(err.message); else onSaved();
  }

  if (readOnly && item) {
    return (
      <Modal title={title} onClose={onClose}>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className={`slot pointer-events-none ${item.importance === 'key' ? 'slot-key' : ''}`}>{itemIcon(item)}</span>
            <div>
              <p className="text-sm text-vellum">Количество: {item.qty}</p>
              <p className="text-sm text-dust">{item.importance === 'key' ? 'Важный предмет' : 'Обычный предмет'}</p>
            </div>
          </div>
          {(item.condition || item.status) && <p className="text-vellum">{[item.condition && `Состояние: ${item.condition}`, item.status && `Статус: ${item.status}`].filter(Boolean).join(' · ')}</p>}
          {item.description ? <p className="whitespace-pre-wrap text-parchment">{item.description}</p> : <p className="text-dust">Описания нет.</p>}
          {item.locked && <p className="text-sm text-dust">🔒 Выдано мастером. Менять предмет может только мастер.</p>}
          {extra}
        </div>
      </Modal>
    );
  }

  if (!ack) {
    return (
      <Modal title="Прежде чем добавить" onClose={onClose}>
        <div className="space-y-4">
          <p className="rounded-sm border-2 border-blood bg-blood/20 p-3 text-parchment">{settings.strikeWarning}</p>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            <span>Понимаю и согласен(на)</span>
          </label>
          <div className="flex gap-2">
            <button className="btn btn-gold" disabled={!understood} onClick={() => setAck(true)}>Продолжить</button>
            <button className="btn btn-ghost" onClick={onClose}>Отмена</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={title} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4">
        <div>
          <span className="label">Значок</span>
          <div className="flex flex-wrap items-center gap-1">
            {ICONS.map((ic) => (
              <button key={ic} type="button" onClick={() => setIcon(ic)} aria-label={`Значок ${ic}`}
                className={`h-9 w-9 border-2 text-xl ${icon === ic ? 'border-gold bg-gold/20' : 'border-gold/20'}`} style={{ borderRadius: 'var(--radius)' }}>{ic}</button>
            ))}
            <input className="input ml-2 w-16 text-center" maxLength={4} value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Свой значок" placeholder="…" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
          <div>
            <label className="label" htmlFor="in">Название</label>
            <input id="in" className="input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="iq">Кол-во</label>
            <input id="iq" type="number" min={0} className="input" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </div>
        </div>
        <div>
          <span className="label">Тип</span>
          <div className="flex gap-2">
            <button type="button" aria-pressed={importance === 'key'} className={`btn btn-sm ${importance === 'key' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setImportance('key')}>✦ Важный</button>
            <button type="button" aria-pressed={importance === 'ordinary'} className={`btn btn-sm ${importance === 'ordinary' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setImportance('ordinary')}>◈ Обычный</button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="ic">Состояние</label><input id="ic" className="input" maxLength={60} value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="новое, потёртое, сломано" /></div>
          <div><label className="label" htmlFor="is">Статус</label><input id="is" className="input" maxLength={60} value={status} onChange={(e) => setStatus(e.target.value)} placeholder="в руках, в рюкзаке, заложено" /></div>
        </div>
        <div>
          <label className="label" htmlFor="id">Описание</label>
          <textarea id="id" className="input min-h-[5rem]" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {ownerId && (
          <div>
            <span id="vis" className="label">Кто видит этот предмет</span>
            <VisibilityPicker labelId="vis" players={players.filter((p) => p.id !== ownerId)} visibility={visibility} viewers={viewers} onChange={(v, ids) => { setVisibility(v); setViewers(ids); }} />
          </div>
        )}
        {isDm && (
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
            <span>🔒 Заблокировать: игрок не сможет менять этот предмет</span>
          </label>
        )}
        {error && <p role="alert" className="text-blood-light">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-gold" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Отмена</button>
          {!creating && <button type="button" className="btn btn-danger ml-auto" onClick={remove}>Удалить</button>}
        </div>
        {extra}
      </form>
    </Modal>
  );
}
