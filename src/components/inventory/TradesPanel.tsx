import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { nameOf, usePlayers } from '../../lib/players';
import { fmtDate } from '../../lib/util';
import type { Trade, TradeItem } from '../../lib/types';

const LABEL: Record<Trade['status'], string> = { pending: 'ждёт ответа', accepted: 'принят', declined: 'отклонён', cancelled: 'отменён' };

function lines(items: TradeItem[] | undefined, side: TradeItem['side']) {
  const l = (items ?? []).filter((i) => i.side === side);
  return l.length ? l.map((i) => `${i.inventory_items?.icon ?? '◈'} ${i.inventory_items?.name ?? 'предмет'} ×${i.qty}`).join(', ') : 'ничего';
}

export default function TradesPanel({ me, onChanged }: { me: string; onChanged: () => void }) {
  const players = usePlayers();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('trades')
      .select('*, trade_items(*, inventory_items(name, icon))')
      .or(`from_id.eq.${me},to_id.eq.${me}`)
      .order('created_at', { ascending: false })
      .limit(30);
    setTrades((data as unknown as Trade[]) ?? []);
  }, [me]);
  useEffect(() => { load(); }, [load]);

  async function accept(id: string) {
    setError('');
    const { error: err } = await supabase.rpc('accept_trade', { p_trade: id });
    if (err) setError(err.message);
    await load();
    onChanged();
  }
  async function setStatus(id: string, status: 'cancelled' | 'declined') {
    const { error: err } = await supabase.from('trades').update({ status, resolved_at: new Date().toISOString() }).eq('id', id);
    if (err) setError(err.message);
    load();
  }

  if (trades.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="title-rule text-2xl">Обмены</h2>
      {error && <p role="alert" className="text-blood-light">{error}</p>}
      <ul className="space-y-2">
        {trades.map((t) => {
          const incoming = t.to_id === me;
          return (
            <li key={t.id} className="panel space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-parchment">{incoming ? `От ${nameOf(players, t.from_id)}` : `Для ${nameOf(players, t.to_id)}`}</span>
                <span className="badge border-gold/40 text-vellum">{LABEL[t.status]}</span>
                <span className="ml-auto text-sm text-dust">{fmtDate(t.created_at)}</span>
              </div>
              <p className="text-sm text-vellum">{incoming ? 'Вам отдают' : 'Вы отдаёте'}: {lines(t.trade_items, 'give')}</p>
              <p className="text-sm text-vellum">{incoming ? 'С вас просят' : 'Вы просите'}: {lines(t.trade_items, 'want')}</p>
              {t.message && <p className="text-sm italic text-dust">«{t.message}»</p>}
              {t.status === 'pending' && (
                <div className="flex gap-2 pt-1">
                  {incoming ? (
                    <>
                      <button className="btn btn-gold btn-sm" onClick={() => accept(t.id)}>Принять</button>
                      <button className="btn btn-danger btn-sm" onClick={() => setStatus(t.id, 'declined')}>Отклонить</button>
                    </>
                  ) : (
                    <button className="btn btn-danger btn-sm" onClick={() => setStatus(t.id, 'cancelled')}>Отменить</button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
