import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { BODY_FONTS, HEADING_FONTS, PRESETS, applyTheme, publicAssetUrl, useSettings, type Colors, type Settings } from '../lib/settings';
import { compressImage } from '../lib/util';

const COLOR_FIELDS: { key: keyof Colors; label: string; hint: string }[] = [
  { key: 'bg', label: 'Фон сайта', hint: 'самый тёмный (или светлый) цвет за всем' },
  { key: 'surface', label: 'Карточки и панели', hint: 'фон карточек, чата, форм' },
  { key: 'text', label: 'Текст', hint: 'основной цвет букв' },
  { key: 'accent', label: 'Акцент', hint: 'кнопки, рамки, заголовки' },
  { key: 'danger', label: 'Предупреждения', hint: 'секреты мастера, удаление, страйки' },
];

const TEXT_FIELDS: { key: keyof Settings; label: string; long?: boolean }[] = [
  { key: 'siteName', label: 'Название сайта' },
  { key: 'tagline', label: 'Подсказка в строке поиска на главной' },
  { key: 'sectionsTitle', label: 'Заголовок блока с разделами на главной' },
  { key: 'latestTitle', label: 'Заголовок блока с новыми записями' },
  { key: 'navHome', label: 'Меню: главная' },
  { key: 'navBrowse', label: 'Меню: все записи' },
  { key: 'navRequests', label: 'Меню: заявки' },
  { key: 'navChat', label: 'Меню: чаты' },
  { key: 'navProfile', label: 'Меню: профиль' },
  { key: 'navStash', label: 'Меню: общий склад' },
  { key: 'navGoals', label: 'Меню: цели' },
  { key: 'navJournal', label: 'Меню: журнал' },
  { key: 'navMap', label: 'Меню: карта' },
  { key: 'requestsIntro', label: 'Пояснение на странице заявок', long: true },
  { key: 'strikeWarning', label: 'Предупреждение перед добавлением предмета (про страйки)', long: true },
];

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-3">
      <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--c-gold))]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export default function AdminSettings() {
  const { settings, save } = useSettings();
  const [draft, setDraft] = useState<Settings>(settings);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState<string[]>([]);

  useEffect(() => { applyTheme(draft.colors); }, [draft.colors]);
  useEffect(() => () => applyTheme(settings.colors), [settings.colors]);
  useEffect(() => {
    supabase.from('entries').select('tags').then(({ data }) => {
      const s = new Set<string>();
      (data ?? []).forEach((r: { tags: string[] }) => r.tags.forEach((t) => s.add(t)));
      setTags(Array.from(s).sort());
    });
  }, []);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v });
  const setColor = (k: keyof Colors, v: string) => setDraft({ ...draft, colors: { ...draft.colors, [k]: v } });

  async function upload(kind: 'logoPath' | 'bannerPath', file: File | null) {
    if (!file) return;
    setMsg(null);
    try {
      const { blob, ext } = await compressImage(file, kind === 'logoPath' ? 256 : 1600);
      const path = `${kind}-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from('site-assets').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
      if (error) throw error;
      set(kind, path);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Не удалось загрузить картинку' });
    }
  }

  async function onSave() {
    setBusy(true);
    setMsg(null);
    const err = await save(draft);
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Сохранено. Игроки увидят изменения сразу.' });
  }

  const toggleTag = (t: string) =>
    set('hiddenTags', draft.hiddenTags.includes(t) ? draft.hiddenTags.filter((x) => x !== t) : [...draft.hiddenTags, t]);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-xl">Тексты и меню</h2>
        {TEXT_FIELDS.map((f) => (
          <div key={f.key}>
            <label className="label" htmlFor={f.key}>{f.label}</label>
            {f.long ? (
              <textarea id={f.key} className="input min-h-[5rem]" value={draft[f.key] as string} onChange={(e) => set(f.key, e.target.value as never)} />
            ) : (
              <input id={f.key} className="input" value={draft[f.key] as string} onChange={(e) => set(f.key, e.target.value as never)} />
            )}
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl">Цвета</h2>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft({ ...draft, colors: p.colors })}>
              <span className="inline-flex gap-0.5" aria-hidden>
                {[p.colors.bg, p.colors.surface, p.colors.accent].map((c, i) => (
                  <span key={i} className="inline-block h-4 w-4 border border-white/30" style={{ background: c }} />
                ))}
              </span>
              {p.name}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {COLOR_FIELDS.map((f) => (
            <div key={f.key} className="panel flex items-center gap-3">
              <input type="color" aria-label={f.label} value={draft.colors[f.key]} onChange={(e) => setColor(f.key, e.target.value)} className="h-10 w-14 cursor-pointer border-2 border-gold/40 bg-transparent" />
              <div>
                <div className="font-display text-parchment">{f.label}</div>
                <div className="text-xs text-dust">{f.hint}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl">Оформление</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="hf">Шрифт заголовков</label>
            <select id="hf" className="input" value={draft.headingFont} onChange={(e) => set('headingFont', e.target.value)}>
              {Object.keys(HEADING_FONTS).map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="bf">Шрифт текста</label>
            <select id="bf" className="input" value={draft.bodyFont} onChange={(e) => set('bodyFont', e.target.value)}>
              {Object.keys(BODY_FONTS).map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="fs">Размер текста по умолчанию</label>
            <select id="fs" className="input" value={draft.fontScale} onChange={(e) => set('fontScale', e.target.value as Settings['fontScale'])}>
              <option value="normal">Обычный</option>
              <option value="large">Крупный</option>
              <option value="xl">Очень крупный</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="cr">Углы</label>
            <select id="cr" className="input" value={draft.corners} onChange={(e) => set('corners', e.target.value as Settings['corners'])}>
              <option value="sharp">Острые (как в игре)</option>
              <option value="soft">Скруглённые</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ui">Стиль панелей</label>
            <select id="ui" className="input" value={draft.uiStyle} onChange={(e) => set('uiStyle', e.target.value as Settings['uiStyle'])}>
              <option value="bevel">Объёмные рамки и кнопки</option>
              <option value="flat">Плоский, без теней</option>
            </select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="panel space-y-2">
            <span className="label">Логотип</span>
            {draft.logoPath && <img src={publicAssetUrl(draft.logoPath)} alt="Логотип" className="h-12 w-12 object-contain" />}
            <input type="file" accept="image/*" className="block text-sm text-vellum" onChange={(e) => upload('logoPath', e.target.files?.[0] ?? null)} />
            {draft.logoPath && <button type="button" className="btn btn-danger btn-sm" onClick={() => set('logoPath', '')}>Убрать</button>}
          </div>
          <div className="panel space-y-2">
            <span className="label">Баннер в шапке</span>
            {draft.bannerPath && <img src={publicAssetUrl(draft.bannerPath)} alt="Баннер" className="h-16 w-full object-cover" />}
            <input type="file" accept="image/*" className="block text-sm text-vellum" onChange={(e) => upload('bannerPath', e.target.files?.[0] ?? null)} />
            {draft.bannerPath && <button type="button" className="btn btn-danger btn-sm" onClick={() => set('bannerPath', '')}>Убрать</button>}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl">Главная страница</h2>
        <Check label="Показывать блок с разделами" checked={draft.homeShowSections} onChange={(v) => set('homeShowSections', v)} />
        <Check label="Показывать блок с новыми записями" checked={draft.homeShowLatest} onChange={(v) => set('homeShowLatest', v)} />
        <div>
          <label className="label" htmlFor="ho">Что идёт первым</label>
          <select id="ho" className="input w-auto" value={draft.homeOrder} onChange={(e) => set('homeOrder', e.target.value as Settings['homeOrder'])}>
            <option value="sections">Сначала разделы</option>
            <option value="latest">Сначала новые записи</option>
          </select>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl">Чаты</h2>
        <Check label="Показывать чаты в меню" checked={draft.chatEnabled} onChange={(v) => set('chatEnabled', v)} />
        <Check label="Мастер может читать личные чаты игроков (игроки увидят пометку об этом)" checked={draft.dmSeesAllChats} onChange={(v) => set('dmSeesAllChats', v)} />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl">Скрытые теги</h2>
        <p className="text-sm text-dust">Отмеченные теги не показываются в списке фильтров. Искать по ним и открывать с записей по-прежнему можно.</p>
        {tags.length === 0 && <p className="text-dust">Тегов пока нет.</p>}
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => {
            const on = draft.hiddenTags.includes(t);
            return (
              <button key={t} type="button" aria-pressed={on} onClick={() => toggleTag(t)}
                className={`badge ${on ? 'border-blood bg-blood/20 text-blood-light line-through' : 'border-gold/40 text-vellum'}`}>#{t}</button>
            );
          })}
        </div>
      </section>

      {msg && <p role="status" className={msg.ok ? 'text-gold-light' : 'text-blood-light'}>{msg.text}</p>}
      <button className="btn btn-gold" onClick={onSave} disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить настройки'}</button>
    </div>
  );
}
