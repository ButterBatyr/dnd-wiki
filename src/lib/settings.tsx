import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { SITE_NAME, supabase } from './supabase';

export interface Colors {
  bg: string;
  surface: string;
  text: string;
  accent: string;
  danger: string;
}
export interface Settings {
  siteName: string;
  tagline: string;
  sectionsTitle: string;
  latestTitle: string;
  navHome: string;
  navBrowse: string;
  navRequests: string;
  navChat: string;
  navProfile: string;
  navStash: string;
  navGoals: string;
  navJournal: string;
  navMap: string;
  requestsIntro: string;
  strikeWarning: string;
  chatEnabled: boolean;
  chatOpen: boolean;
  dmSeesAllChats: boolean;
  hiddenTags: string[];
  colors: Colors;
  headingFont: string;
  bodyFont: string;
  fontScale: 'normal' | 'large' | 'xl';
  corners: 'sharp' | 'soft';
  uiStyle: 'bevel' | 'flat';
  logoPath: string;
  bannerPath: string;
  homeOrder: 'sections' | 'latest';
  homeShowSections: boolean;
  homeShowLatest: boolean;
}

export const PRESETS: { id: string; name: string; colors: Colors }[] = [
  { id: 'parchment', name: 'Пергамент и золото', colors: { bg: '#130f0b', surface: '#1d1712', text: '#eadfc4', accent: '#c9a24b', danger: '#9b3a24' } },
  { id: 'emerald', name: 'Изумрудный лес', colors: { bg: '#0b1410', surface: '#12201a', text: '#dfeadc', accent: '#5fb38a', danger: '#a8453a' } },
  { id: 'crimson', name: 'Багровый', colors: { bg: '#150c0d', surface: '#211214', text: '#efdcd6', accent: '#d0594a', danger: '#e08a3c' } },
  { id: 'moon', name: 'Лунное серебро', colors: { bg: '#0d1119', surface: '#151b28', text: '#dfe6f2', accent: '#8fb4e8', danger: '#c4566b' } },
  { id: 'daylight', name: 'Светлый пергамент', colors: { bg: '#efe4c8', surface: '#f8f0da', text: '#2a2117', accent: '#8a5a12', danger: '#9b2f1b' } },
];

// Шрифты с кириллицей (грузятся с Google Fonts только когда выбраны)
export const HEADING_FONTS: Record<string, string> = {
  Philosopher: 'Philosopher:wght@400;700',
  'Ruslan Display': 'Ruslan+Display',
  'Cormorant SC': 'Cormorant+SC:wght@500;700',
  'Alegreya SC': 'Alegreya+SC:wght@400;700',
  'Marck Script': 'Marck+Script',
  'Press Start 2P': 'Press+Start+2P',
};
export const BODY_FONTS: Record<string, string> = {
  Spectral: 'Spectral:ital,wght@0,400;0,600;1,400',
  Alegreya: 'Alegreya:ital,wght@0,400;0,700;1,400',
  Lora: 'Lora:ital,wght@0,400;0,600;1,400',
  'PT Serif': 'PT+Serif:ital,wght@0,400;0,700;1,400',
  Nunito: 'Nunito:wght@400;700',
};

export const DEFAULTS: Settings = {
  siteName: SITE_NAME,
  tagline: 'Найдите предмет, героя или событие кампании',
  sectionsTitle: 'Разделы',
  latestTitle: 'Новые записи',
  navHome: 'Главная',
  navBrowse: 'Все записи',
  navRequests: 'Заявки',
  navChat: 'Чаты',
  navProfile: 'Профиль',
  navStash: 'Склад',
  navGoals: 'Цели',
  navJournal: 'Журнал',
  navMap: 'Карта',
  requestsIntro: 'Нашли предмет, место или документ? Напишите, что у вас есть, и мастер добавит описание в записи. Заметили ошибку в записи? Нажмите «Предложить правку» на её странице.',
  strikeWarning: 'Добавляйте только то, что есть в игре. Предметы «для рофла» и бессмысленные записи мастер может засчитать как нарушение: после 3 страйков вы потеряете право добавлять и менять предметы.',
  chatEnabled: true,
  chatOpen: false,
  dmSeesAllChats: false,
  hiddenTags: [],
  colors: PRESETS[0].colors,
  headingFont: 'Philosopher',
  bodyFont: 'Spectral',
  fontScale: 'normal',
  corners: 'sharp',
  uiStyle: 'bevel',
  logoPath: '',
  bannerPath: '',
  homeOrder: 'sections',
  homeShowSections: true,
  homeShowLatest: true,
};

const HEX = /^#[0-9a-f]{6}$/i;
type RGB = [number, number, number];
const toRgb = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t)) as RGB;
const css = (c: RGB) => c.join(' ');

export function applyTheme(colors: Colors) {
  const safe = (k: keyof Colors) => (HEX.test(colors[k]) ? colors[k] : PRESETS[0].colors[k]);
  const bg = toRgb(safe('bg'));
  const surface = toRgb(safe('surface'));
  const text = toRgb(safe('text'));
  const accent = toRgb(safe('accent'));
  const danger = toRgb(safe('danger'));
  const vars: Record<string, string> = {
    '--c-ink': css(bg),
    '--c-coal': css(surface),
    '--c-bark': css(mix(surface, text, 0.08)),
    '--c-parchment': css(text),
    '--c-vellum': css(mix(text, bg, 0.22)),
    '--c-dust': css(mix(text, bg, 0.5)),
    '--c-gold': css(accent),
    '--c-gold-light': css(mix(accent, text, 0.35)),
    '--c-gold-dark': css(mix(accent, bg, 0.4)),
    '--c-blood': css(danger),
    '--c-blood-light': css(mix(danger, text, 0.3)),
  };
  const root = document.documentElement;
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', safe('bg'));
}

function applyLook(s: Settings, scale: string) {
  const root = document.documentElement;
  const sizes: Record<string, string> = { normal: '100%', large: '112%', xl: '125%' };
  root.style.fontSize = sizes[scale] ?? '100%';
  root.style.setProperty('--radius', s.corners === 'soft' ? '10px' : '2px');
  root.setAttribute('data-ui', s.uiStyle);
  const h = HEADING_FONTS[s.headingFont] ? s.headingFont : 'Philosopher';
  const b = BODY_FONTS[s.bodyFont] ? s.bodyFont : 'Spectral';
  root.style.setProperty('--font-display', `'${h}', Georgia, serif`);
  root.style.setProperty('--font-body', `'${b}', Georgia, serif`);
  if (h !== 'Philosopher' || b !== 'Spectral') {
    const href = `https://fonts.googleapis.com/css2?family=${HEADING_FONTS[h]}&family=${BODY_FONTS[b]}&display=swap`;
    let link = document.getElementById('dnd-fonts') as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = 'dnd-fonts';
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }
}

export const publicAssetUrl = (path: string) =>
  path ? supabase.storage.from('site-assets').getPublicUrl(path).data.publicUrl : '';

// Личные настройки игрока (хранятся только в его браузере)
export interface Prefs {
  light: boolean;
  scale: '' | 'normal' | 'large' | 'xl';
}
const PREF_KEY = 'dnd-wiki-prefs';
const readPrefs = (): Prefs => {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}');
    return { light: Boolean(p.light), scale: p.scale ?? '' };
  } catch {
    return { light: false, scale: '' };
  }
};

const CACHE_KEY = 'dnd-wiki-settings';
function merge(d: Partial<Settings> | null | undefined): Settings {
  return { ...DEFAULTS, ...(d ?? {}), colors: { ...DEFAULTS.colors, ...(d?.colors ?? {}) } };
}
function readCache(): Settings {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return merge(JSON.parse(raw));
  } catch { /* ignore */ }
  return DEFAULTS;
}
// Сразу применяем сохранённый вид, чтобы не мигали цвета по умолчанию
export function applyCachedTheme() {
  const s = readCache();
  const p = readPrefs();
  applyTheme(p.light ? PRESETS[4].colors : s.colors);
  applyLook(s, p.scale || s.fontScale);
}

interface Ctx {
  settings: Settings;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  save: (s: Settings) => Promise<string | null>;
}
const SettingsCtx = createContext<Ctx>({ settings: DEFAULTS, prefs: { light: false, scale: '' }, setPrefs: () => {}, save: async () => null });
export const useSettings = () => useContext(SettingsCtx);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(readCache);
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);

  const apply = useCallback((data: Partial<Settings> | null) => {
    const s = merge(data);
    setSettings(s);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    applyTheme(prefs.light ? PRESETS[4].colors : settings.colors);
    applyLook(settings, prefs.scale || settings.fontScale);
    document.title = settings.siteName;
  }, [settings, prefs]);

  useEffect(() => {
    supabase.from('site_settings').select('data').eq('id', 1).maybeSingle().then(({ data }) => {
      if (data) apply((data as { data: Partial<Settings> }).data);
    });
    const ch = supabase
      .channel('site-settings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_settings' }, (p) => {
        const row = p.new as { data?: Partial<Settings> };
        if (row?.data) apply(row.data);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [apply]);

  const setPrefs = (p: Prefs) => {
    setPrefsState(p);
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch { /* ignore */ }
  };

  const save = async (s: Settings) => {
    const { error } = await supabase.from('site_settings').upsert({ id: 1, data: s, updated_at: new Date().toISOString() });
    if (error) return error.message;
    apply(s);
    return null;
  };

  return <SettingsCtx.Provider value={{ settings, prefs, setPrefs, save }}>{children}</SettingsCtx.Provider>;
}
