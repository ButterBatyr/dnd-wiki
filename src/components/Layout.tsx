import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { publicAssetUrl, useSettings } from '../lib/settings';
import AnnouncementHost from './AnnouncementHost';

export default function Layout({ children }: { children: ReactNode }) {
  const { isDm, profile, signOut } = useAuth();
  const { settings: s } = useSettings();

  // Верхнее меню на компьютере: всё сразу
  const desktop = [
    { to: '/', end: true, label: s.navHome },
    { to: '/browse', end: false, label: s.navBrowse },
    { to: '/journal', end: false, label: s.navJournal },
    { to: '/map', end: false, label: s.navMap },
    { to: '/goals', end: false, label: s.navGoals },
    { to: '/stash', end: false, label: s.navStash },
    ...(s.chatEnabled ? [{ to: '/chat', end: false, label: s.navChat }] : []),
    { to: '/profile', end: false, label: s.navProfile },
    { to: '/inventory', end: false, label: s.navRequests },
    ...(isDm ? [{ to: '/admin', end: false, label: 'Админка' }] : []),
  ];
  // Нижняя панель на телефоне: пять слотов, остальное в «Ещё»
  const hotbar = [
    { to: '/', end: true, icon: '🏰', label: s.navHome },
    { to: '/browse', end: false, icon: '📖', label: s.navBrowse },
    ...(s.chatEnabled ? [{ to: '/chat', end: false, icon: '💬', label: s.navChat }] : []),
    { to: '/profile', end: false, icon: '🎒', label: s.navProfile },
    { to: '/more', end: false, icon: '☰', label: 'Ещё' },
  ];

  const top = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap border-b-4 px-1 py-2 font-display text-base no-underline ${
      isActive ? 'border-gold text-gold-light' : 'border-transparent text-vellum hover:text-gold-light'
    }`;
  const slot = ({ isActive }: { isActive: boolean }) =>
    `hot-slot flex min-w-0 flex-col items-center gap-0.5 px-1 py-1.5 text-[11px] leading-tight no-underline ${
      isActive ? 'active text-gold-light' : 'text-vellum'
    }`;

  const logo = publicAssetUrl(s.logoPath);
  const banner = publicAssetUrl(s.bannerPath);

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4">
      <header className="pt-4">
        {banner && <img src={banner} alt="" className="mb-3 h-28 w-full border-2 border-gold-dark object-cover sm:h-40" style={{ borderRadius: 'var(--radius)' }} />}
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-3 font-display text-2xl text-gold-light no-underline sm:text-3xl">
            {logo && <img src={logo} alt="" className="h-10 w-10 object-contain" />}
            {s.siteName}
          </Link>
          <div className="flex items-center gap-3 text-sm text-dust">
            <span className="hidden sm:inline">
              {profile?.display_name}
              {isDm && ' (DM)'}
            </span>
            <button className="btn btn-ghost btn-sm" onClick={signOut}>Выйти</button>
          </div>
        </div>
        <nav className="mt-2 hidden flex-wrap gap-x-6 border-b-2 border-gold-dark md:flex" aria-label="Основная навигация">
          {desktop.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end} className={top}>{i.label}</NavLink>
          ))}
        </nav>
      </header>

      <main className="flex-1 pb-28 pt-5 md:pb-8 md:pt-6">{children}</main>

      <nav
        aria-label="Основная навигация"
        className="hotbar fixed inset-x-0 bottom-0 z-40 grid md:hidden"
        style={{ gridTemplateColumns: `repeat(${hotbar.length}, minmax(0, 1fr))`, paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {hotbar.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className={slot}>
            <span className="text-xl" aria-hidden>{i.icon}</span>
            <span className="max-w-full truncate">{i.label}</span>
          </NavLink>
        ))}
      </nav>
      <AnnouncementHost />
    </div>
  );
}
