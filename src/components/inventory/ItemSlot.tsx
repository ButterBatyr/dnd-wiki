import type { Item } from '../../lib/types';

export const itemIcon = (i: Pick<Item, 'icon' | 'importance'>) => i.icon || (i.importance === 'key' ? '✦' : '◈');

// Слот инвентаря: иконка, количество в углу, подсказка при наведении (на телефоне — нажатие открывает карточку)
export default function ItemSlot({ item, onClick }: { item: Item; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${item.name}, количество ${item.qty}`}
      className={`slot group ${item.importance === 'key' ? 'slot-key' : ''}`}
    >
      <span aria-hidden>{itemIcon(item)}</span>
      {item.qty > 1 && <span className="slot-qty">{item.qty}</span>}
      {item.locked && <span className="absolute left-0.5 top-0 text-[0.7rem]" aria-hidden>🔒</span>}
      {item.visibility !== 'all' && item.owner_id && <span className="absolute right-0.5 top-0 text-[0.7rem]" aria-hidden>👁</span>}
      <span className="tooltip pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-56 -translate-x-1/2 p-2 text-left group-hover:block group-focus-visible:block">
        <span className="block font-display text-base leading-tight text-gold-light">{item.name}{item.qty > 1 ? ` ×${item.qty}` : ''}</span>
        {(item.condition || item.status) && (
          <span className="block text-xs text-vellum">{[item.condition, item.status].filter(Boolean).join(' · ')}</span>
        )}
        {item.description && <span className="mt-1 line-clamp-4 block text-xs text-parchment">{item.description}</span>}
        {item.locked && <span className="mt-1 block text-xs text-dust">Выдано мастером</span>}
      </span>
    </button>
  );
}
