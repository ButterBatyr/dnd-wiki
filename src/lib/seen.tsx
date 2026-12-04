import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

type Kind = 'entry' | 'journal';
interface Ctx {
  isNew: (kind: Kind, id: string, releasedAt: string | null | undefined) => boolean;
  mark: (kind: Kind, id: string) => void;
}
const SeenCtx = createContext<Ctx>({ isNew: () => false, mark: () => {} });
export const useSeen = () => useContext(SeenCtx);

// «Новое» = открыто после вашей регистрации и ещё не просмотрено вами
export function SeenProvider({ children }: { children: ReactNode }) {
  const { profile, isDm } = useAuth();
  const [seen, setSeen] = useState<Set<string>>(new Set());

  useEffect(() => {
    supabase.from('seen_marks').select('kind, ref_id').then(({ data }) => {
      setSeen(new Set(((data as { kind: string; ref_id: string }[]) ?? []).map((r) => `${r.kind}:${r.ref_id}`)));
    });
  }, []);

  const isNew: Ctx['isNew'] = useCallback(
    (kind, id, releasedAt) => {
      if (isDm || !profile || !releasedAt) return false;
      return new Date(releasedAt) > new Date(profile.created_at) && !seen.has(`${kind}:${id}`);
    },
    [seen, profile, isDm],
  );

  const mark: Ctx['mark'] = useCallback(
    (kind, id) => {
      if (isDm || seen.has(`${kind}:${id}`)) return;
      setSeen((s) => new Set(s).add(`${kind}:${id}`));
      supabase.from('seen_marks').upsert({ kind, ref_id: id }, { onConflict: 'user_id,kind,ref_id', ignoreDuplicates: true }).then(() => {});
    },
    [seen, isDm],
  );

  return <SeenCtx.Provider value={{ isNew, mark }}>{children}</SeenCtx.Provider>;
}
