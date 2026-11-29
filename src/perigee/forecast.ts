// Прогноз сессии для главной (шаг 12 в docs/specs/06-audit-fixes.md, находка В3). Чистые функции.
//
// «312 слов ждут повторения» — стена, после которой бросают. Главная говорит, сколько займёт сессия и сколько их до
// чистого расписания, а гору не показывает: человеку предстоит одна сессия, а не 312 слов.

import { Collection } from "../types";
import { isDueAt, memoryStrength } from "../utils/srs";
import { SESSION_CARDS, pickCards } from "./plan";

// Секунд на слово. Темп свой — по последним дням с занятиями; пока их нет — среднее: 20 слов ≈ 5 минут. Границы
// отсекают перекосы истории: в ней вместе все режимы (Блиц — две секунды на ответ), а вкладку могли забыть открытой
export const DEFAULT_PACE = 14;
export const PACE_MIN = 8;
export const PACE_MAX = 25;
const PACE_DAYS = 14;
const PACE_CARDS = 10; // день с парой карточек о темпе не говорит
// Новое слово длиннее: знакомство и две проверки, но проверки выбором быстрые
const FRESH_WEIGHT = 1.5;

/** Больше стольких сессий до чистого расписания — число не называем: это была бы та же гора в других единицах */
export const SESSIONS_SHOWN = 5;

export interface PaceDay {
  date: string;
  cardsStudied?: number;
  timeSpent?: number;
}

/** Секунд на слово: медиана по последним дням, а не среднее, — один забытый экран не меняет прогноз */
export function secondsPerWord(history: readonly PaceDay[]): number {
  const days = history
    .filter((d) => (d.cardsStudied ?? 0) >= PACE_CARDS && (d.timeSpent ?? 0) > 0)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, PACE_DAYS)
    .map((d) => d.timeSpent! / d.cardsStudied!)
    .sort((a, b) => a - b);
  if (days.length === 0) return DEFAULT_PACE;
  const mid = Math.floor(days.length / 2);
  const median = days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2;
  return Math.min(PACE_MAX, Math.max(PACE_MIN, median));
}

export interface SessionForecast {
  /** К повторению всего — не только в этой сессии */
  due: number;
  /** Новых слов в этой сессии */
  fresh: number;
  /** Сколько минут займёт сессия — округлённо, не меньше одной */
  minutes: number;
  /** Сколько сессий до чистого расписания, считая эту */
  sessions: number;
}

/** Что будет в сессии, если начать её сейчас: те же слова, что возьмёт pickCards */
export function forecastSession(collections: Collection[], history: readonly PaceDay[], now: Date, dailyNew?: number): SessionForecast {
  const cards = pickCards(collections, now, false, undefined, dailyNew);
  const fresh = cards.filter((c) => c.isNew).length;
  const seconds = (cards.length - fresh + fresh * FRESH_WEIGHT) * secondsPerWord(history);
  const due = collections.reduce((n, col) => n + col.cards.filter((c) => isDueAt(c, now)).length, 0);
  return { due, fresh, minutes: Math.max(1, Math.round(seconds / 60)), sessions: Math.ceil(due / SESSION_CARDS) };
}

// ── Знания вместо количества (находка В4) ───────────────────────────────────

export interface Knowledge {
  /** Начатые, но ещё не крепкие */
  working: number;
  /** Крепкие — интервал от месяца */
  strong: number;
  /** Держатся неделю и дольше: крепнут и крепкие. По ним — вехи: до первого крепкого слова даже без ошибок 23–40 дней,
   *  и новичок месяц видел бы ноль, а неделю слово держит уже со второго-третьего повтора (2–8-й день) */
  held: number;
}

/** Слова курса по силе памяти — те же ступени, что в плане набора (memoryStrength) */
export function knowledge(collections: Collection[]): Knowledge {
  const out: Knowledge = { working: 0, strong: 0, held: 0 };
  for (const col of collections) {
    for (const card of col.cards) {
      const s = memoryStrength(card);
      if (s === 0) continue;
      if (s === 3) out.strong += 1;
      else out.working += 1;
      if (s >= 2) out.held += 1;
    }
  }
  return out;
}
