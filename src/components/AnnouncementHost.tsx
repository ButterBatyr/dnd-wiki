import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import type { Announcement } from '../lib/types';

// Сообщения мастера поверх экрана: показываются, пока игрок не нажмёт «Понятно»
export default function AnnouncementHost() {
  const { session, isDm } = useAuth();
  const [queue, setQueue] = useState<Announcement[]>([]);
  const me = session?.user.id;

  useEffect(() => {
    if (!me || isDm) return;
    let live = true;
    (async () => {
      const since = new Date(Date.now() - 14 * 86400000).toISOString();
      const [a, r] = await Promise.all([
        supabase.from('announcements').select('*').gte('created_at', since).order('created_at'),
        supabase.from('announcement_reads').select('announcement_id'),
      ]);
      if (!live) return;
      const read = new Set(((r.data as { announcement_id: string }[]) ?? []).map((x) => x.announcement_id));
      setQueue(((a.data as Announcement[]) ?? []).filter((x) => !read.has(x.id)));
    })();
    const ch = supabase
      .channel('announcements')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'announcements' }, (p) => {
        const n = p.new as Announcement;
        setQueue((q) => (q.some((x) => x.id === n.id) ? q : [...q, n]));
      })
      .subscribe();
    return () => { live = false; supabase.removeChannel(ch); };
  }, [me, isDm]);

  const current = queue[0];
  if (!current) return null;

  async function dismiss() {
    const id = current.id;
    setQueue((q) => q.slice(1));
    await supabase.from('announcement_reads').upsert({ announcement_id: id }, { onConflict: 'announcement_id,user_id', ignoreDuplicates: true });
  }

  return createPortal(
    <div role="alertdialog" aria-modal="true" aria-label="Сообщение от мастера" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4">
      <div className="frame w-full max-w-md p-6 text-center">
        <p className="seal mb-3">Послание мастера</p>
        {current.title && <h2 className="mb-2 text-2xl">{current.title}</h2>}
        <p className="whitespace-pre-wrap text-left text-parchment">{current.body}</p>
        <button className="btn btn-gold mt-5" onClick={dismiss} autoFocus>
          Понятно{queue.length > 1 ? ` (ещё ${queue.length - 1})` : ''}
        </button>
      </div>
    </div>,
    document.body,
  );
}
