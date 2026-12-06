import { DEFAULT_LANGUAGE, Language, deviceLanguageTags, startLanguage } from './languages';
import { deviceTimeZone } from './regionLanguages';
import { hadSignInOnDevice } from '../utils/profileCache';
import { onboardingDone } from '../utils/firstRun';
import { en, type Translations } from './base';

export type { Language } from './languages';
export type { Translations } from './base';

// Каждый язык, кроме английского, — свой файл сборки: человек скачивает только тот язык, который читает
// (шаг 18, docs/specs/09-lithuanian.md). Все файлы при этом лежат в офлайн-кэше, как и остальной код
const loaders: Record<Exclude<Language, 'en'>, () => Promise<{ default: Translations }>> = {
  de: () => import('./packs/de'),
  es: () => import('./packs/es'),
  fr: () => import('./packs/fr'),
  lt: () => import('./packs/lt'),
  no: () => import('./packs/no'),
  'pt-BR': () => import('./packs/pt-BR'),
  ru: () => import('./packs/ru'),
  uk: () => import('./packs/uk'),
};

const loaded: Partial<Record<Language, Translations>> = { en };

// Переводы уже загруженного языка; пока язык не загружен — английский
export const getTranslations = (lang: Language): Translations => loaded[lang] ?? en;

export const isLoaded = (lang: Language): boolean => lang in loaded;

// Загружает язык. Не вышло (нет сети при первом заходе) — отказ: вызывающий решает, остаться ли на английском.
// Неудача не запоминается — при следующей попытке файл запрашивается снова
export const loadTranslations = async (lang: Language): Promise<Translations> => {
  const ready = loaded[lang];
  if (ready) return ready;
  const pack = (await loaders[lang as Exclude<Language, 'en'>]()).default;
  loaded[lang] = pack;
  return pack;
};

// До первого кадра: язык запуска загружается, чтобы интерфейс сразу открылся на нём, без мигания английского.
// Не загрузился — приложение откроется на английском (getTranslations), а язык останется сохранённым
// и загрузится при следующем запуске
export const loadStartLanguage = (): Promise<unknown> => {
  const lang = getCurrentLanguage();
  return lang === DEFAULT_LANGUAGE ? Promise.resolve() : loadTranslations(lang).catch(() => undefined);
};

const LANGUAGE_KEY = 'appLanguage';

export const savedLanguage = (): string | null => {
  try {
    return localStorage.getItem(LANGUAGE_KEY);
  } catch {
    return null;
  }
};

export const getCurrentLanguage = (): Language => {
  const saved = savedLanguage();
  // Следы прежних запусков: копия профиля (вход) или пройденное знакомство. Новичок к следующему
  // запуску уже с сохранённым языком (закрепляется при входе), так что сюда попадают только те,
  // кто пользовался Kolo до 0.4.1 и язык сам не выбирал
  const returning = !saved && (hadSignInOnDevice() || onboardingDone());
  const lang = startLanguage({ saved, returning, browserTags: deviceLanguageTags(), timeZone: deviceTimeZone() });
  if (returning) setLanguage(lang);
  return lang;
};

export const setLanguage = (lang: Language): void => {
  try {
    localStorage.setItem(LANGUAGE_KEY, lang);
  } catch {
    // Хранилище закрыто (приватный режим) — язык просто не запомнится
  }
};
