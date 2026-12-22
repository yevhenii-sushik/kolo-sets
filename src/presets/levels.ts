import { LANGUAGES, PAUSED_LANGUAGES, type Language } from "../locales/languages";

// Готовые наборы Kolo: уровни, темы и языки перевода. Чистый модуль — им пользуются и страница,
// и тест содержимого. Спецификация — docs/specs/05-ready-sets.md

export const PRESET_LEVELS = ["A1", "A2", "B1", "B2"] as const;
export type PresetLevel = (typeof PRESET_LEVELS)[number];

// Темы уровня. Порядок — порядок в списке, в папке уровня и в том, как Perigee вводит новые слова.
// Темы общие для всех курсов, названия — в words.ready.topics на всех языках интерфейса
export const PRESET_TOPICS: Record<PresetLevel, readonly string[]> = {
  A1: [
    "greetings",
    "numbers",
    "time",
    "people",
    "food",
    "home",
    "city",
    "shopping",
    "health",
    "clothes",
    "weather",
    "work",
    "leisure",
    "verbs",
    "adjectives",
    "small-words",
  ],
  A2: [
    "daily-routine",
    "dates-numbers",
    "appearance",
    "housework",
    "furniture",
    "cooking",
    "restaurant",
    "travel",
    "roads",
    "directions",
    "doctor",
    "sport",
    "nature",
    "jobs",
    "school",
    "communication",
    "feelings",
    "celebrations",
    "services",
    "in-the-shop",
    "friends",
    "frequency",
    "verbs-a2",
    "adjectives-a2",
    "linking-words",
  ],
  B1: [
    "career",
    "job-search",
    "workplace",
    "education",
    "media",
    "technology",
    "environment",
    "outdoors",
    "society",
    "life-in-norway",
    "money",
    "housing",
    "lifestyle",
    "nutrition",
    "emergencies",
    "relationships",
    "family-life",
    "opinions",
    "travel-trouble",
    "culture",
    "books-films",
    "city-life",
    "paperwork",
    "science",
    "personality",
    "hobbies",
    "complaints",
    "abstract",
    "connectors",
    "expressions",
    "verbs-b1",
    "adjectives-b1",
  ],
  B2: [
    "politics",
    "economy",
    "law",
    "crime",
    "healthcare",
    "psychology",
    "migration",
    "working-life",
    "business",
    "consumption",
    "housing-market",
    "climate",
    "energy",
    "landscape",
    "research",
    "digital",
    "education-system",
    "media-debate",
    "history",
    "beliefs",
    "arts",
    "urban",
    "welfare",
    "equality",
    "international",
    "argumentation",
    "emotions-b2",
    "behaviour",
    "language",
    "trends",
    "formal",
    "particle-verbs",
    "prepositions",
    "idioms",
    "connectors-b2",
    "abstract-b2",
    "verbs-b2",
    "verbs-b2-more",
    "adjectives-b2",
    "adverbs-b2",
  ],
};

export interface PresetCard {
  id: string; // постоянный в пределах набора
  word: string;
  partOfSpeech: string; // ключ из words.pos
  explanation: string; // на изучаемом языке, может быть пустым
  // То же объяснение на родном языке ученика: ключ — код языка интерфейса. Не перевод слова, а смысл и оттенки
  // употребления. Есть только там, где разрешает nativeExplanationLanguages (норвежский A1–A2 — на русском)
  explanationTr?: Partial<Record<Language, string>>;
  example: string;
  // Ключ — код языка интерфейса. Переводы на языки на паузе (PAUSED_LANGUAGES) в старых наборах остаются,
  // но не показываются
  translation: Partial<Record<Language | (typeof PAUSED_LANGUAGES)[number], string>>;
}

// Файл набора: src/presets/<курс>/<уровень>/<тема>.json — курс, уровень и тема берутся из пути
export interface PresetFile {
  version: number;
  cards: PresetCard[];
}

export interface PresetSet extends PresetFile {
  id: string;
  course: string;
  level: PresetLevel;
  topic: string;
}

export const presetId = (course: string, level: PresetLevel, topic: string) => `${course}-${level.toLowerCase()}-${topic}`;

// Уровень и тема набора по id готового набора ('nb-b1-work' → B1, work): промпт ИИ в импорте
// просит слова того же уровня (docs/specs/15-words-tab.md, С4)
export const parsePresetId = (id: string): { level: PresetLevel; topic: string } | null => {
  const m = id.match(/^.+?-([abc][12])-(.+)$/);
  const level = m?.[1].toUpperCase() as PresetLevel | undefined;
  return m && level && PRESET_LEVELS.includes(level) ? { level, topic: m[2] } : null;
};

const topicRank = (level: PresetLevel, topic: string) => {
  const i = PRESET_TOPICS[level].indexOf(topic);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};

// Сначала по уровню, внутри уровня — по порядку тем
export const comparePresets = (a: { level: PresetLevel; topic: string }, b: { level: PresetLevel; topic: string }) =>
  PRESET_LEVELS.indexOf(a.level) - PRESET_LEVELS.indexOf(b.level) || topicRank(a.level, a.topic) - topicRank(b.level, b.topic);

// Язык интерфейса и курс одного языка: у норвежского интерфейс 'no', курс 'nb'; у португальского — 'pt-BR' и 'pt'
const UI_COURSE: Record<string, string> = { no: "nb", "pt-BR": "pt" };

// На какие языки переведены слова набора: все языки интерфейса, кроме языка самого курса
export const translationLanguages = (course: string): Language[] =>
  LANGUAGES.map((l) => l.code).filter((code) => (UI_COURSE[code] ?? code) !== course);

// Перевод по умолчанию — на язык интерфейса. Если он совпадает с языком курса (норвежский интерфейс,
// курс норвежского) — на английский
export const defaultTranslationLanguage = (course: string, ui: Language): Language => {
  const langs = translationLanguages(course);
  if (langs.includes(ui)) return ui;
  return langs.includes("en") ? "en" : langs[0];
};

// Языки перевода уровня. По умолчанию — все языки перевода курса; норвежский A2–B2 — только на русский
// (решение пользователя 2026-12-22, docs/specs/13-norwegian-b2.md). Уровень без перевода на выбранный язык
// на вкладке «Наборы Kolo» не показывается, а «Первые шаги» его не предлагают
const LEVEL_TRANSLATIONS: Record<string, Partial<Record<PresetLevel, readonly Language[]>>> = {
  nb: { A2: ["ru"], B1: ["ru"], B2: ["ru"] },
};

export const levelTranslationLanguages = (course: string, level: PresetLevel): Language[] => {
  const all = translationLanguages(course);
  const only = LEVEL_TRANSLATIONS[course]?.[level];
  return only ? all.filter((code) => only.includes(code)) : all;
};

// На каких языках у карточек уровня есть объяснение на родном языке ученика (explanationTr). Решение пользователя
// 2026-12-22 (docs/specs/15-words-tab.md, С5): объяснение по умолчанию на изучаемом языке, а до B1 рядом кнопка
// «на русском» — новичку норвежское объяснение не всегда по силам. С B1 — только норвежский: поле запрещено
const NATIVE_EXPLANATIONS: Record<string, Partial<Record<PresetLevel, readonly Language[]>>> = {
  nb: { A1: ["ru"], A2: ["ru"] },
};

export const nativeExplanationLanguages = (course: string, level: PresetLevel): readonly Language[] =>
  NATIVE_EXPLANATIONS[course]?.[level] ?? [];
