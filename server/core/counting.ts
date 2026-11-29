// Одно правило зачёта для всех режимов (docs/specs/06-audit-fixes.md, шаг 11). Чистые функции: по ним решает
// сервер, и по ним же клиент показывает, сколько осталось до зачёта.
import type { Kind } from "./xp";

// Начатое засчитывается: столько ответов хватает и при выходе с середины
export const COUNT_FROM = 10;
// Пройденное до конца засчитывается и короче, но не от одного слова: карточки по набору из одного слова давали
// полный день. Пять — столько же слов просят «Первые шаги». Сессии Perigee это не касается: её длину выбирает Kolo
export const FINISHED_MIN = 5;

const GAMES: readonly Kind[] = ["speed", "survival", "match"];

/** Сколько ответов нужно, чтобы тренировка из total слов засчиталась. null — слов мало, не засчитается */
export function answersToCount(kind: Kind, total: number): number | null {
  if (GAMES.includes(kind)) return COUNT_FROM;
  if (kind !== "perigee" && total < FINISHED_MIN) return null;
  return Math.min(COUNT_FROM, total);
}

export interface Countable {
  kind: Kind;
  cards: number;
  partial?: boolean; // ушёл с середины
  practice?: boolean; // закрепление: не тренировка само по себе
}

/** Засчитывается ли тренировка: день в орбиту, серия и счётчики */
export function isCounted({ kind, cards, partial, practice }: Countable): boolean {
  if (partial || practice) return cards >= COUNT_FROM;
  // Пройдено до конца: в тренировке было ровно столько слов, сколько ответов
  const need = answersToCount(kind, cards);
  return need !== null && cards >= need;
}

export interface LeaveState {
  counted: boolean; // выйти сейчас — тренировка засчитается
  partial: boolean; // не все слова отвечены
  more: number | null; // сколько ответов до зачёта; null — слов мало, зачёта не будет, спрашивать не о чем
}

/**
 * Что будет, если выйти сейчас: answered — незачтённых ответов, left — слов без ответа. Все слова отвечены, а
 * повторы ошибок ещё идут — это законченная тренировка, а не брошенная. В Блице слов «впереди» нет: left = 1
 */
export function leaveState(kind: Kind, answered: number, left: number): LeaveState {
  const partial = left > 0;
  const need = answersToCount(kind, answered + left);
  if (need === null) return { counted: false, partial, more: null };
  const more = Math.max(0, need - answered);
  return { counted: more === 0, partial, more };
}
