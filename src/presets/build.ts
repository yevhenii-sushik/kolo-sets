import type { Card, Collection } from "../types";
import type { Language } from "../locales/languages";
import { initialSRS } from "../utils/srs";
import type { PresetCard, PresetSet } from "./levels";

export interface BuildOptions {
  lang: Language; // язык перевода
  name: string; // название темы на языке интерфейса
  voice: string; // голос курса
  courseId: string;
  now: Date;
  // Сколько карточек уже добавлено в этом же действии («весь уровень»): createdAt идут дальше по порядку
  offset?: number;
  folderId?: string;
}

// Объяснение на языке перевода набора (docs/specs/15-words-tab.md, С5). Нет на этом языке (английский перевод,
// уровни с B1) — поля в карточке нет вовсе, карточка такая же, как раньше
const nativeExplanation = (c: PresetCard, lang: string): { explanationNative?: string } => {
  const text = (c.explanationTr as Record<string, string | undefined> | undefined)?.[lang];
  return text ? { explanationNative: text } : {};
};

// Готовый набор → обычный набор человека: чистое расписание, свои id, отметка, откуда он.
// createdAt карточек — по порядку (now + offset + номер, в мс): Perigee вводит новые слова по createdAt,
// так что слова приходят в порядке тем и внутри темы, а не вперемешку (docs/specs/05-ready-sets.md)
export function buildPresetCollection(set: PresetSet, o: BuildOptions): Collection {
  const offset = o.offset ?? 0;
  const cards: Card[] = set.cards.map((c, i) => ({
    id: crypto.randomUUID(),
    word: c.word,
    translation: c.translation[o.lang] ?? c.translation.en ?? Object.values(c.translation)[0] ?? "",
    explanation: c.explanation,
    ...nativeExplanation(c, o.lang),
    example: c.example,
    partOfSpeech: c.partOfSpeech,
    srsData: initialSRS(o.now),
    createdAt: new Date(o.now.getTime() + offset + i),
    presetCardId: c.id,
  }));
  return {
    id: crypto.randomUUID(),
    name: o.name,
    language: o.voice,
    courseId: o.courseId,
    cards,
    createdAt: new Date(o.now.getTime() + offset),
    ...(o.folderId ? { folderId: o.folderId } : {}),
    preset: { id: set.id, version: set.version, lang: o.lang },
  };
}

// Объяснение на родном языке — перевод объяснения Kolo, поэтому живёт, только пока норвежское объяснение в карточке
// то же, что в файле (docs/specs/15-words-tab.md, С5б). Человек переписал объяснение по-своему — русское о другом
// тексте, кнопка «на русском» показала бы чужое: поле уходит. Вернул текст Kolo — поле вернётся при сверке
const sameExplanation = (card: Card, source: PresetCard) => card.explanation.trim() === (source.explanation ?? "").trim();

// Правка слова в наборе (CardListItem → CollectionEditPage): новое объяснение — русское, сделанное к старому, уходит
export function editCard(card: Card, patch: Omit<Card, "id" | "srsData" | "createdAt">): Card {
  const next = { ...card, ...patch };
  if (next.explanationNative === undefined || next.explanation.trim() === card.explanation.trim()) return next;
  const { explanationNative: _stale, ...rest } = next;
  return rest;
}

// Уже добавленный набор Kolo: поля, которые человек не правит сам, догоняют файл набора по presetCardId —
// расписание, id и текст карточки не трогаем. Пока это объяснение на родном языке (explanationNative): оно
// появилось после того, как наборы A1–A2 уже добавляли (docs/specs/15-words-tab.md, С5). Слово, перевод и
// объяснение человек мог поправить сам, поэтому их исправления по новой version — отдельный шаг
// (docs/specs/05-ready-sets.md, «Не в первой волне»). Своё объяснение — без русского (sameExplanation).
// null — менять нечего, записи не будет
export function syncPresetCollection(col: Collection, set: PresetSet): Collection | null {
  if (!col.preset || col.preset.id !== set.id) return null;
  const lang = col.preset.lang;
  const byId = new Map(set.cards.map((c) => [c.id, c]));
  let changed = false;
  const cards = col.cards.map((card) => {
    const source = card.presetCardId ? byId.get(card.presetCardId) : undefined;
    if (!source) return card;
    const text = sameExplanation(card, source) ? nativeExplanation(source, lang).explanationNative : undefined;
    if (card.explanationNative === text) return card;
    changed = true;
    const { explanationNative: _old, ...rest } = card;
    return text ? { ...rest, explanationNative: text } : rest;
  });
  return changed ? { ...col, cards } : null;
}
