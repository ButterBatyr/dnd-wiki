import type { Player, Visibility } from '../lib/types';
import { Avatar } from '../lib/players';

export function PlayerPicker({ players, value, onChange }: { players: Player[]; value: string[]; onChange: (ids: string[]) => void }) {
  if (players.length === 0) return <p className="text-sm text-dust">Других игроков пока нет.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {players.map((p) => {
        const on = value.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== p.id) : [...value, p.id])}
            className={`flex items-center gap-2 border-2 px-2 py-1 font-display text-sm ${on ? 'border-gold bg-gold/20 text-gold-light' : 'border-gold/30 text-vellum hover:border-gold/60'}`}
            style={{ borderRadius: 'var(--radius)' }}
          >
            <Avatar path={p.avatar_path} name={p.display_name ?? '?'} size={22} />
            {p.display_name}
            {on && <span aria-hidden>✓</span>}
          </button>
        );
      })}
    </div>
  );
}

const OPTIONS: { id: Visibility; label: string; hint: string }[] = [
  { id: 'all', label: 'Все игроки', hint: 'Увидят все' },
  { id: 'selected', label: 'Выбранные игроки', hint: 'Только отмеченные ниже, вы и мастер' },
  { id: 'private', label: 'Только я', hint: 'Видите только вы и мастер' },
];

// Кто увидит предмет или будущую запись. Мастер видит всё всегда.
export function VisibilityPicker({ players, visibility, viewers, onChange, labelId }: {
  players: Player[];
  visibility: Visibility;
  viewers: string[];
  onChange: (v: Visibility, viewers: string[]) => void;
  labelId?: string;
}) {
  return (
    <div className="space-y-2" role="radiogroup" aria-labelledby={labelId}>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={visibility === o.id}
            title={o.hint}
            onClick={() => onChange(o.id, o.id === 'selected' ? viewers : [])}
            className={`btn btn-sm ${visibility === o.id ? 'btn-gold' : 'btn-ghost'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-dust">{OPTIONS.find((o) => o.id === visibility)?.hint}. Мастер всегда видит всё.</p>
      {visibility === 'selected' && <PlayerPicker players={players} value={viewers} onChange={(ids) => onChange('selected', ids)} />}
    </div>
  );
}
