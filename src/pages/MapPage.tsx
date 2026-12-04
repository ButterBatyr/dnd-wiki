import { useCallback, useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { removeImage, uploadImage, useSignedUrl } from '../lib/images';
import { compressImage } from '../lib/util';
import type { MapRow, Pin } from '../lib/types';

export default function MapPage() {
  const { isDm } = useAuth();
  const [maps, setMaps] = useState<MapRow[]>([]);
  const [active, setActive] = useState<string>('');
  const [pins, setPins] = useState<Pin[]>([]);
  const [zoom, setZoom] = useState(100);
  const [addMode, setAddMode] = useState(false);
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [entryId, setEntryId] = useState('');
  const [entries, setEntries] = useState<{ id: string; title: string }[]>([]);
  const [selected, setSelected] = useState<Pin | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const map = maps.find((m) => m.id === active) ?? null;
  const url = useSignedUrl(map?.image_path ?? null, 'maps');

  const loadMaps = useCallback(async () => {
    const { data } = await supabase.from('maps').select('*').order('created_at');
    const list = (data as MapRow[]) ?? [];
    setMaps(list);
    setActive((a) => (list.some((m) => m.id === a) ? a : list[0]?.id ?? ''));
  }, []);
  const loadPins = useCallback(async () => {
    if (!active) { setPins([]); return; }
    const { data } = await supabase.from('map_pins').select('*').eq('map_id', active);
    setPins((data as Pin[]) ?? []);
  }, [active]);

  useEffect(() => { loadMaps(); }, [loadMaps]);
  useEffect(() => { loadPins(); setSelected(null); setDraft(null); }, [loadPins]);
  useEffect(() => {
    if (!isDm) return;
    supabase.from('entries').select('id, title').order('title').limit(500).then(({ data }) => setEntries((data as { id: string; title: string }[]) ?? []));
  }, [isDm]);

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setError('');
    try {
      const { blob, ext } = await compressImage(file, 3000);
      const path = await uploadImage(blob, ext, 'maps');
      const { error: err } = await supabase.from('maps').insert({ title: newTitle.trim() || 'Карта', image_path: path, status: 'unreleased' });
      if (err) { await removeImage(path, 'maps'); throw err; }
      setNewTitle(''); setFile(null);
      loadMaps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить карту');
    } finally { setBusy(false); }
  }

  function onMapClick(e: MouseEvent<HTMLDivElement>) {
    if (!addMode || !isDm) return;
    const r = e.currentTarget.getBoundingClientRect();
    setDraft({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    setSelected(null);
  }

  async function savePin(e: FormEvent) {
    e.preventDefault();
    if (!draft || !active) return;
    const { error: err } = await supabase.from('map_pins').insert({
      map_id: active, x: draft.x, y: draft.y, label: label.trim(), note: note.trim() || null, entry_id: entryId || null, status: 'released',
    });
    if (err) { setError(err.message); return; }
    setDraft(null); setLabel(''); setNote(''); setEntryId('');
    loadPins();
  }

  async function togglePin(p: Pin) {
    await supabase.from('map_pins').update({ status: p.status === 'released' ? 'unreleased' : 'released' }).eq('id', p.id);
    setSelected(null); loadPins();
  }
  async function deletePin(p: Pin) {
    await supabase.from('map_pins').delete().eq('id', p.id);
    setSelected(null); loadPins();
  }
  async function toggleMap() {
    if (!map) return;
    await supabase.from('maps').update({ status: map.status === 'released' ? 'unreleased' : 'released' }).eq('id', map.id);
    loadMaps();
  }
  async function deleteMap() {
    if (!map || !window.confirm(`Удалить карту «${map.title}» со всеми метками?`)) return;
    await supabase.from('maps').delete().eq('id', map.id);
    await removeImage(map.image_path, 'maps');
    loadMaps();
  }

  return (
    <div className="space-y-4">
      <h1 className="title-rule text-3xl">Карта</h1>

      {maps.length === 0 && <p className="text-dust">{isDm ? 'Загрузите первую карту ниже.' : 'Мастер ещё не открыл карту.'}</p>}

      {maps.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {maps.map((m) => (
              <button key={m.id} onClick={() => setActive(m.id)}
                className={`badge text-sm ${active === m.id ? 'border-gold bg-gold text-ink' : 'border-gold/40 text-vellum'}`}>
                {m.title}{isDm && m.status === 'unreleased' ? ' (скрыта)' : ''}
              </button>
            ))}
            <span className="ml-auto flex items-center gap-1">
              <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => Math.max(100, z - 50))} aria-label="Уменьшить">−</button>
              <span className="w-12 text-center text-sm text-dust">{zoom}%</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => Math.min(400, z + 50))} aria-label="Увеличить">+</button>
            </span>
          </div>

          {isDm && map && (
            <div className="panel flex flex-wrap items-center gap-2">
              <button className={`btn btn-sm ${addMode ? 'btn-gold' : 'btn-ghost'}`} onClick={() => { setAddMode(!addMode); setDraft(null); }}>
                {addMode ? 'Режим меток: нажмите на карту' : 'Поставить метку'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={toggleMap}>{map.status === 'released' ? 'Скрыть карту' : 'Открыть карту игрокам'}</button>
              <button className="btn btn-danger btn-sm ml-auto" onClick={deleteMap}>Удалить карту</button>
            </div>
          )}

          <div className="frame max-h-[75dvh] overflow-auto p-1">
            <div className="relative" style={{ width: `${zoom}%`, cursor: addMode ? 'crosshair' : 'default' }} onClick={onMapClick}>
              {url ? <img src={url} alt={map?.title ?? 'Карта'} className="block w-full select-none" draggable={false} /> : <div className="aspect-[4/3] animate-pulse bg-bark" />}
              {pins.map((p) => (
                <button key={p.id} type="button"
                  onClick={(e) => { e.stopPropagation(); setSelected(p); setDraft(null); }}
                  aria-label={p.label}
                  className={`absolute -translate-x-1/2 -translate-y-full text-2xl drop-shadow-[0_2px_0_rgba(0,0,0,0.8)] ${p.status === 'unreleased' ? 'opacity-50' : ''}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}>📍</button>
              ))}
              {draft && <span className="absolute -translate-x-1/2 -translate-y-full text-2xl" style={{ left: `${draft.x}%`, top: `${draft.y}%` }} aria-hidden>📌</span>}
            </div>
          </div>

          {selected && (
            <div className="panel space-y-2">
              <h2 className="text-xl">{selected.label}</h2>
              {selected.note && <p className="whitespace-pre-wrap text-vellum">{selected.note}</p>}
              {selected.entry_id && <Link to={`/e/${selected.entry_id}`}>Открыть запись</Link>}
              {isDm && (
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-ghost btn-sm" onClick={() => togglePin(selected)}>{selected.status === 'released' ? 'Скрыть метку' : 'Открыть метку'}</button>
                  <button className="btn btn-danger btn-sm" onClick={() => deletePin(selected)}>Удалить метку</button>
                </div>
              )}
              <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Закрыть</button>
            </div>
          )}

          {draft && (
            <form onSubmit={savePin} className="panel space-y-3">
              <h2 className="text-lg">Новая метка</h2>
              <input className="input" required placeholder="Название места" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Название метки" />
              <textarea className="input min-h-[3.5rem]" placeholder="Заметка (необязательно)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Заметка" />
              <select className="input" value={entryId} onChange={(e) => setEntryId(e.target.value)} aria-label="Связанная запись">
                <option value="">Без связанной записи</option>
                {entries.map((en) => <option key={en.id} value={en.id}>{en.title}</option>)}
              </select>
              <div className="flex gap-2">
                <button className="btn btn-gold btn-sm">Сохранить метку</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(null)}>Отмена</button>
              </div>
            </form>
          )}
        </>
      )}

      {isDm && (
        <form onSubmit={upload} className="panel space-y-3">
          <h2 className="text-lg">Добавить карту</h2>
          <input className="input" placeholder="Название карты" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label="Название карты" />
          <input type="file" accept="image/*" className="block text-sm text-vellum" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button className="btn btn-gold btn-sm" disabled={!file || busy}>{busy ? 'Загружаем…' : 'Загрузить'}</button>
        </form>
      )}
      {error && <p role="alert" className="text-blood-light">{error}</p>}
    </div>
  );
}
