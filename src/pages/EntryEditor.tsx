import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { removeImage, uploadImage, useSignedUrl } from '../lib/images';
import { usePlayers } from '../lib/players';
import { CropFrame } from '../components/CropFrame';
import ImageCropper from '../components/ImageCropper';
import { compressImage, orderedCategories, parseTags } from '../lib/util';
import type { Category, Crop, Entry, Status } from '../lib/types';
import MarkdownView from '../components/MarkdownView';
import { PlayerPicker } from '../components/PlayerPicker';

export default function EntryEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const players = usePlayers();
  const requestId = params.get('request');

  const [cats, setCats] = useState<Category[]>([]);
  const [title, setTitle] = useState(params.get('title') ?? '');
  const [summary, setSummary] = useState('');
  const [badge, setBadge] = useState('');
  const [crop, setCrop] = useState<Crop | null>(null);
  const [cropping, setCropping] = useState(false);
  const [body, setBody] = useState('');
  const [secret, setSecret] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tags, setTags] = useState('');
  const [status, setStatus] = useState<Status>('unreleased');
  const [viewers, setViewers] = useState<string[]>([]);
  const [wish, setWish] = useState('');
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [oldImage, setOldImage] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('categories').select('*').then(({ data }) => setCats((data as Category[]) ?? []));
  }, []);

  // Создание по заявке игрока: подставляем, кто, по его желанию, увидит запись
  useEffect(() => {
    if (!requestId || id) return;
    supabase.from('requests').select('player_id, visibility, share_with').eq('id', requestId).maybeSingle().then(({ data }) => {
      const r = data as { player_id: string; visibility: 'all' | 'selected' | 'private'; share_with: string[] } | null;
      if (!r) return;
      if (r.visibility === 'all') { setStatus('released'); setWish('Игрок хочет, чтобы запись видели все.'); }
      else {
        setStatus('shared');
        setViewers(Array.from(new Set([r.player_id, ...(r.visibility === 'selected' ? r.share_with : [])])));
        setWish(r.visibility === 'selected' ? 'Игрок хочет показать запись только выбранным игрокам.' : 'Игрок хочет, чтобы запись видел только он (и вы).');
      }
    });
  }, [requestId, id]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      const { data } = await supabase.from('entries').select('*').eq('id', id).maybeSingle();
      if (!data) { setError('Запись не найдена'); setLoading(false); return; }
      const e = data as Entry;
      setTitle(e.title); setBody(e.body); setSummary(e.summary ?? ''); setBadge(e.badge ?? ''); setCrop(e.image_crop);
      setCategoryId(e.category_id ?? ''); setTags(e.tags.join(', ')); setStatus(e.status); setViewers(e.viewer_ids ?? []);
      setImagePath(e.image_path); setOldImage(e.image_path);
      const s = await supabase.from('entry_secrets').select('body').eq('entry_id', id).maybeSingle();
      setSecret((s.data as { body: string } | null)?.body ?? '');
      setLoading(false);
    })();
  }, [id]);

  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const savedUrl = useSignedUrl(file ? null : imagePath);
  const previewSrc = filePreview ?? savedUrl;
  const options = useMemo(() => orderedCategories(cats), [cats]);
  const presets = cats.find((c) => c.id === categoryId)?.statuses ?? [];

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    let uploaded: string | null = null;
    try {
      let path = imagePath;
      if (file) {
        const { blob, ext } = await compressImage(file);
        uploaded = await uploadImage(blob, ext);
        path = uploaded;
      }
      const row = {
        title: title.trim(),
        body,
        summary: summary.trim(),
        badge: badge.trim() || null,
        image_crop: path ? crop : null,
        image_path: path,
        category_id: categoryId || null,
        tags: parseTags(tags),
        status,
        viewer_ids: status === 'shared' ? viewers : [],
      };
      let entryId = id;
      if (id) {
        const { error: err } = await supabase.from('entries').update(row).eq('id', id);
        if (err) throw err;
      } else {
        const { data, error: err } = await supabase.from('entries').insert(row).select('id').single();
        if (err) throw err;
        entryId = (data as { id: string }).id;
      }
      if (secret.trim()) {
        const { error: err } = await supabase.from('entry_secrets').upsert({ entry_id: entryId, body: secret });
        if (err) throw err;
      } else {
        await supabase.from('entry_secrets').delete().eq('entry_id', entryId!);
      }
      if (requestId) {
        const { error: err } = await supabase.from('requests').update({ status: 'approved', entry_id: entryId }).eq('id', requestId);
        if (err) throw err;
      }
      if (oldImage && oldImage !== path) await removeImage(oldImage);
      nav(`/e/${entryId}`);
    } catch (err) {
      if (uploaded) await removeImage(uploaded);
      setError(err instanceof Error ? err.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-dust">Загружаем…</p>;

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl space-y-5">
      <h1 className="title-rule text-3xl">{id ? 'Редактирование записи' : 'Новая запись'}</h1>
      {requestId && <p className="panel text-vellum">Запись создаётся по заявке игрока. После сохранения заявка станет «одобрена» и привяжется к записи. {wish}</p>}

      <div>
        <label className="label" htmlFor="t">Название</label>
        <input id="t" className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="c">Раздел</label>
          <select id="c" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">— без раздела —</option>
            {options.map(({ cat, depth }) => <option key={cat.id} value={cat.id}>{'– '.repeat(depth) + cat.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="g">Теги (через запятую)</label>
          <input id="g" className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="лаборатория, документ" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="bd">Статус записи (необязательно)</label>
          <input id="bd" className="input" list="badge-presets" value={badge} maxLength={30} onChange={(e) => setBadge(e.target.value)} placeholder="жив, сломан, важен…" />
          <datalist id="badge-presets">{presets.map((p) => <option key={p.label} value={p.label} />)}</datalist>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="sm">Краткое описание для карточки (до 240 знаков)</label>
        <textarea id="sm" className="input min-h-[4.5rem]" maxLength={240} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Если оставить пустым, возьмётся начало основного текста" />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="label mb-0" htmlFor="b">Описание (Markdown)</label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview(!preview)}>{preview ? 'Править' : 'Предпросмотр'}</button>
        </div>
        {preview ? (
          <div className="panel min-h-[12rem]"><MarkdownView text={body} /></div>
        ) : (
          <textarea id="b" className="input min-h-[12rem] font-body" value={body} onChange={(e) => setBody(e.target.value)}
            placeholder={'Текст записи. Поддерживается **жирный**, *курсив*, # заголовки, - списки, > цитаты.'} />
        )}
      </div>

      <div>
        <label className="label" htmlFor="s">Секрет мастера (виден только вам, игроки не получат этот текст из базы)</label>
        <textarea id="s" className="input min-h-[6rem] border-blood/50" value={secret} onChange={(e) => setSecret(e.target.value)} />
      </div>

      <div>
        <span className="label">Картинка</span>
        <div className="flex flex-wrap items-start gap-4">
          {previewSrc && (
            <div className="w-48">
              <CropFrame src={previewSrc} crop={crop} alt="Так картинка выглядит в карточке" className="border-2 border-gold/30" />
              <p className="mt-1 text-xs text-dust">Так будет в карточке</p>
            </div>
          )}
          <div className="space-y-2">
            <input type="file" accept="image/*" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setCrop(null); }} className="block text-sm text-vellum" />
            {previewSrc && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCropping(true)}>Обрезать для карточки</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => { setFile(null); setImagePath(null); setCrop(null); }}>Убрать картинку</button>
              </div>
            )}
          </div>
        </div>
      </div>
      {cropping && previewSrc && (
        <ImageCropper src={previewSrc} initial={crop} onCancel={() => setCropping(false)} onDone={(c) => { setCrop(c); setCropping(false); }} />
      )}

      <div className="panel space-y-3">
        <span className="label">Кто видит запись</span>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Кто видит запись">
          <option value="unreleased">Скрыто (только мастер)</option>
          <option value="shared">Выбранные игроки</option>
          <option value="released">Все игроки</option>
        </select>
        {status === 'shared' && <PlayerPicker players={players.filter((p) => p.role !== 'dm')} value={viewers} onChange={setViewers} />}
      </div>

      {error && <p role="alert" className="text-blood-light">{error}</p>}
      <div className="flex gap-3">
        <button className="btn btn-gold" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
        <Link to={id ? `/e/${id}` : '/admin'} className="btn btn-ghost no-underline">Отмена</Link>
      </div>
    </form>
  );
}
