import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/settings';

export default function More() {
  const { isDm } = useAuth();
  const { settings: s } = useSettings();
  const items = [
    { to: '/journal', icon: '📜', label: s.navJournal, hint: 'Итоги сессий' },
    { to: '/map', icon: '🗺️', label: s.navMap, hint: 'Места и метки' },
    { to: '/goals', icon: '🎯', label: s.navGoals, hint: 'Основные и побочные' },
    { to: '/stash', icon: '📦', label: s.navStash, hint: 'Общий инвентарь отряда' },
    { to: '/players', icon: '🧙', label: 'Игроки', hint: 'Профили отряда' },
    { to: '/inventory', icon: '✉️', label: s.navRequests, hint: 'Заявки мастеру' },
    ...(isDm ? [{ to: '/admin', icon: '⚙️', label: 'Админка', hint: 'Панель мастера' }] : []),
  ];
  return (
    <div className="space-y-4">
      <h1 className="title-rule text-3xl">Ещё</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((i) => (
          <Link key={i.to} to={i.to} className="panel flex items-center gap-4 text-parchment no-underline hover:border-gold">
            <span className="slot pointer-events-none text-3xl" aria-hidden>{i.icon}</span>
            <span>
              <span className="block font-display text-lg text-gold-light">{i.label}</span>
              <span className="text-sm text-dust">{i.hint}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
