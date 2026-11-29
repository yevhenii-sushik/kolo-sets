// Опыт и уровни (docs/specs/02-progression.md → «Опыт и уровни»). Чистые функции.
import { AchievementType } from "../../src/types";
import { COUNT_FROM } from "./counting";

export const DAILY_XP_CAP = 400; // опыт за тренировки в день; бонусы — сверх потолка
export const FIRST_SESSION_BONUS = 5;
export const ORBIT_BONUS = 50;
const GAME_ROUND_MAX = 20;
const PERFECT_QUIZ_BONUS = 10;
// Тест без ошибок засчитывается от 10 вопросов: тест из четырёх слов, пройденный по второму разу,
// угадывается по свежей памяти и превращал бонус и достижения «Идеально» в накрутку
export const PERFECT_QUIZ_MIN = 10;
// Раунд игры засчитывается тренировкой от 10 ответов: иначе один ответ и минута ожидания давали день
// в орбиту недели и серию (docs/specs/perigee.md, «Блиц: понятность и честность»). Правило общее — counting.ts
export const GAME_MIN_ANSWERS = COUNT_FROM;

// Идеальный тест: все ответы верные, вопросов не меньше PERFECT_QUIZ_MIN. Работа над ошибками и тест, брошенный
// с середины (unfinished), — нет: иначе хватало бы выйти после десяти верных
export const isPerfectQuiz = (cards: number, correct: number | undefined, unfinished?: boolean) =>
  !unfinished && cards >= PERFECT_QUIZ_MIN && correct === cards;

export type Kind = "flashcards" | "review" | "quiz" | "speed" | "survival" | "match" | "perigee";

// Опыт за саму тренировку (до потолка)
export function sessionXp(kind: Kind, cards: number, correct?: number, unfinished?: boolean): number {
  switch (kind) {
    case "flashcards":
    case "review":
      return cards;
    // Сессия Perigee: 1 за слово + 1 за верный первый ответ, без бонуса за идеальный тест
    case "perigee":
      return cards + Math.min(correct ?? 0, cards);
    case "quiz": {
      const right = Math.min(correct ?? 0, cards);
      return cards + right + (isPerfectQuiz(cards, correct, unfinished) ? PERFECT_QUIZ_BONUS : 0);
    }
    default:
      return Math.min(correct ?? 0, GAME_ROUND_MAX);
  }
}

// Сколько из «сырого» опыта засчитать с учётом дневного потолка
export function capDaily(raw: number, xpDay: { day: string; amount: number } | undefined, today: string) {
  const used = xpDay?.day === today ? xpDay.amount : 0;
  const gained = Math.max(0, Math.min(raw, DAILY_XP_CAP - used));
  return { gained, xpDay: { day: today, amount: used + gained } };
}

// Переход с уровня L на L+1 стоит 100 + 50 × (L − 1)
export const levelStep = (level: number) => 100 + 50 * (level - 1);

export function levelFromXp(xp: number): { level: number; into: number; next: number } {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= levelStep(level)) {
    rest -= levelStep(level);
    level += 1;
  }
  return { level, into: rest, next: levelStep(level) };
}

// Достижения: крупные — 100, средние — 50, остальные — 25
const BIG = new Set<AchievementType>([
  AchievementType.STREAK_30,
  AchievementType.STREAK_60,
  AchievementType.STREAK_100,
  AchievementType.CARDS_500,
  AchievementType.CARDS_1000,
  AchievementType.FLASHCARDS_100,
  AchievementType.QUIZ_50,
  AchievementType.QUIZ_100,
  AchievementType.PERFECT_QUIZZES_10,
]);
const MID = new Set<AchievementType>([
  AchievementType.STREAK_7,
  AchievementType.STREAK_14,
  AchievementType.CARDS_100,
  AchievementType.CARDS_200,
  AchievementType.FLASHCARDS_50,
  AchievementType.QUIZ_10,
  AchievementType.PERFECT_QUIZZES_3,
  AchievementType.COLLECTIONS_5,
  AchievementType.MARATHON,
  AchievementType.SPEED_DEMON,
]);

export const achievementXp = (id: AchievementType) => (BIG.has(id) ? 100 : MID.has(id) ? 50 : 25);
