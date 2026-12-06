import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Language,
  Translations,
  getCurrentLanguage,
  getTranslations,
  isLoaded,
  loadTranslations,
  savedLanguage,
  setLanguage as saveLanguage,
} from '../locales';
import { getLanguageInfo } from '../locales/languages';
import { auth } from '../firebase/config';

interface I18nContextType {
  language: Language;
  t: Translations;
  setLanguage: (lang: Language) => void;
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getCurrentLanguage());
  // Язык запуска загружен до первого кадра (main.tsx → loadStartLanguage)
  const [t, setT] = useState<Translations>(() => getTranslations(language));
  // Последний выбранный язык: если человек быстро тапнул два языка, побеждает второй, даже если первый загрузится позже
  const wanted = useRef(language);

  // Файл языка не загрузился при запуске (первый заход, связь оборвалась) — интерфейс пока на английском.
  // Пробуем ещё раз сразу и когда вернётся сеть
  useEffect(() => {
    if (isLoaded(language)) return;
    const retry = () =>
      loadTranslations(language)
        .then((pack) => {
          if (wanted.current === language) setT(pack);
        })
        .catch(() => undefined);
    retry();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [language]);

  // <html lang> — для скринридеров, переносов и автоперевода браузера.
  // auth.languageCode — язык писем Firebase (подтверждение почты, сброс пароля); норвежский у Firebase — 'no'
  useEffect(() => {
    document.documentElement.lang = getLanguageInfo(language).htmlLang;
    auth.languageCode = language;
  }, [language]);

  // Язык, угаданный по стране, закрепляем, как только человек вошёл. Иначе он менялся бы в поездке
  // (пояс Испании → испанский), а со следующего запуска человек считался бы «вернувшимся» и получил бы
  // язык браузера (locales/index.ts → getCurrentLanguage)
  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        if (user && !savedLanguage()) saveLanguage(language);
      }),
    [language],
  );

  // Язык переключается, когда его файл загружен, — сразу целиком, без кадра на английском.
  // Не загрузился (нет сети, а файла ещё нет в офлайн-кэше) — остаёмся на прежнем языке
  const setLanguage = (lang: Language) => {
    wanted.current = lang;
    loadTranslations(lang)
      .then((pack) => {
        if (wanted.current !== lang) return;
        setLanguageState(lang);
        setT(pack);
        saveLanguage(lang);
      })
      .catch(() => undefined);
  };

  return (
    <I18nContext.Provider value={{ language, t, setLanguage }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return context;
}
