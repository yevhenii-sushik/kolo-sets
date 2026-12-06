// Озвучка текста с помощью Web Speech API

import { withoutStress } from "./stress";

export interface VoiceOption {
  lang: string;
  name: string;
  voice: SpeechSynthesisVoice;
}

// Получить доступные голоса для языка
export const getAvailableVoices = (lang?: string): VoiceOption[] => {
  const voices = window.speechSynthesis.getVoices();
  
  if (lang) {
    return voices
      .filter(voice => voice.lang.startsWith(lang))
      .map(voice => ({
        lang: voice.lang,
        name: voice.name,
        voice
      }));
  }
  
  return voices.map(voice => ({
    lang: voice.lang,
    name: voice.name,
    voice
  }));
};

// Есть ли голос для языка (nb-NO → любой nb-*). Без него браузер читает слово чужим голосом —
// для аудирования это хуже, чем ничего
export const hasVoiceFor = (lang?: string): boolean =>
  isTTSSupported() && !!lang && getAvailableVoices(lang.split('-')[0]).length > 0;

// Озвучить текст
export const speak = (
  text: string,
  lang: string = 'en-US',
  rate: number = 0.9
): void => {
  // Останавливаем текущую озвучку если идет
  window.speechSynthesis.cancel();
  
  const utterance = new SpeechSynthesisUtterance(textForSpeech(text));
  utterance.lang = lang;
  utterance.rate = rate;
  utterance.pitch = 1.0;
  utterance.volume = 1.0;
  
  // Пытаемся найти подходящий голос
  const voices = window.speechSynthesis.getVoices();
  
  // Приоритет: точное совпадение языка > начинается с кода > первый доступный
  let voice = voices.find(v => v.lang === lang);
  
  if (!voice) {
    const langPrefix = lang.split('-')[0];
    voice = voices.find(v => v.lang.startsWith(langPrefix));
  }
  
  // Для норвежского - ищем nb-NO (Bokmål) или nn-NO (Nynorsk)
  if (!voice && (lang.startsWith('no') || lang.startsWith('nb') || lang.startsWith('nn'))) {
    voice = voices.find(v => v.lang.startsWith('nb-NO') || v.lang.startsWith('nn-NO') || v.lang.startsWith('no'));
  }
  
  if (voice) {
    utterance.voice = voice;
  }
  
  window.speechSynthesis.speak(utterance);
};

// Слово с вариантами («glad / lykkelig», «(to) run») читаем по первому варианту и без скобок — так же
// варианты понимает проверка ответа (src/utils/answerCheck.ts). Иначе голос читал бы «glad слэш lykkelig»
export const wordForSpeech = (word: string): string =>
  (word.split(/[,;/]/)[0] ?? "").replace(/[()]/g, " ").replace(/\s+/g, " ").trim() || word.trim();

// Знак ударения голоса читают по-разному, некоторые на нём спотыкаются — убираем перед озвучкой
// (docs/specs/10-russian-course.md)
export const textForSpeech = (text: string): string => withoutStress(text);

// Озвучить слово карточки
export const speakWord = (word: string, lang?: string): void => speak(wordForSpeech(word), lang);

// Голоса браузер отдаёт не сразу (Chrome — после события voiceschanged). Ждём их перед тестом, но не
// дольше timeoutMs: без голосов тест просто обойдётся без вопросов на слух
export const voicesReady = (timeoutMs = 800): Promise<void> =>
  new Promise((resolve) => {
    if (!isTTSSupported() || window.speechSynthesis.getVoices().length > 0) return resolve();
    const done = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    window.speechSynthesis.addEventListener("voiceschanged", done);
  });

// Остановить озвучку
export const stopSpeaking = (): void => {
  window.speechSynthesis.cancel();
};

// Проверить, поддерживается ли TTS
export const isTTSSupported = (): boolean => {
  return 'speechSynthesis' in window;
};

// Получить язык по коду
export const getLanguageName = (langCode: string): string => {
  const languages: { [key: string]: string } = {
    'en': 'English',
    'en-US': 'English (US)',
    'en-GB': 'English (UK)',
    'no': 'Norsk',
    'nb-NO': 'Norsk (Bokmål)',
    'nn-NO': 'Norsk (Nynorsk)',
    'ru': 'Русский',
    'ru-RU': 'Русский',
    'es': 'Español',
    'es-ES': 'Español (España)',
    'fr': 'Français',
    'fr-FR': 'Français',
    'de': 'Deutsch',
    'de-DE': 'Deutsch',
    'it': 'Italiano',
    'it-IT': 'Italiano',
    'pt': 'Português',
    'pt-BR': 'Português (Brasil)',
    'ja': '日本語',
    'ja-JP': '日本語',
    'ko': '한국어',
    'ko-KR': '한국어',
    'zh': '中文',
    'zh-CN': '中文 (简体)',
    'ar': 'العربية',
    'ar-SA': 'العربية',
    'hi': 'हिन्दी',
    'hi-IN': 'हिन्दी'
  };
  
  return languages[langCode] || langCode;
};

// Популярные языки для быстрого выбора
export const POPULAR_LANGUAGES = [
  { code: 'en-US', name: 'English (US)' },
  { code: 'en-GB', name: 'English (UK)' },
  { code: 'nb-NO', name: 'Norsk (Bokmål)' },
  { code: 'nn-NO', name: 'Norsk (Nynorsk)' },
  { code: 'ru-RU', name: 'Русский' },
  { code: 'es-ES', name: 'Español' },
  { code: 'fr-FR', name: 'Français' },
  { code: 'de-DE', name: 'Deutsch' },
  { code: 'it-IT', name: 'Italiano' },
  { code: 'pt-BR', name: 'Português' },
  { code: 'ja-JP', name: '日本語' },
  { code: 'ko-KR', name: '한국어' },
  { code: 'zh-CN', name: '中文' }
];
