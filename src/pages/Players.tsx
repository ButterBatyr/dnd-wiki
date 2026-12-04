import { Link } from 'react-router-dom';
import { Avatar, usePlayers } from '../lib/players';

export default function Players() {
  const players = usePlayers();
  return (
    <div className="space-y-4">
      <h1 className="title-rule text-3xl">Игроки</h1>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        {players.map((p) => (
          <Link key={p.id} to={`/p/${p.id}`} className="panel flex items-center gap-3 text-parchment no-underline hover:border-gold">
            <Avatar path={p.avatar_path} name={p.display_name ?? '?'} size={48} />
            <span>
              <span className="block font-display text-lg text-gold-light">{p.display_name}</span>
              {p.role === 'dm' && <span className="badge border-gold text-gold-light">мастер</span>}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
