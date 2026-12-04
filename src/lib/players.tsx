import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useSignedUrl } from './images';
import type { Player } from './types';

let cache: Player[] | null = null;

// Список игроков (ник и аватар, без почт); обновляется при каждом открытии страницы
export function usePlayers() {
  const [list, setList] = useState<Player[]>(cache ?? []);
  useEffect(() => {
    let live = true;
    supabase.from('player_directory').select('*').order('display_name').then(({ data }) => {
      if (!live || !data) return;
      cache = data as Player[];
      setList(cache);
    });
    return () => { live = false; };
  }, []);
  return list;
}

export const nameOf = (list: Player[], id: string | null | undefined) =>
  list.find((p) => p.id === id)?.display_name ?? 'игрок';

export function Avatar({ path, name, size = 40 }: { path: string | null; name: string; size?: number }) {
  const url = useSignedUrl(path, 'avatars');
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-sm border-2 border-gold-dark bg-bark font-display text-gold-light"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      aria-hidden
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : initial}
    </span>
  );
}
