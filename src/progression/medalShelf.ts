import { AchievementType } from "../types";

// Полка медалей в профиле (docs/specs/08-profile-orbit-motion.md → «Страница под карточкой»): медали по группам
// значками, а не стеной карточек. Группа — по смыслу медали; новая медаль без группы попадает в «Особые»,
// чтобы не потеряться

// keepsakes — памятные (бета-тестер, огоньки, медали коллекций): у них нет условия в каталоге достижений, группу
// им ставит профиль
export type ShelfGroup = "keepsakes" | "start" | "orbits" | "words" | "training" | "quiz" | "special";

export const SHELF_GROUPS: readonly ShelfGroup[] = ["keepsakes", "start", "orbits", "words", "training", "quiz", "special"];

const START = new Set<string>([
  AchievementType.FIRST_COLLECTION,
  AchievementType.FIRST_STUDY,
  AchievementType.COLLECTIONS_3,
  AchievementType.COLLECTIONS_5,
]);

export function shelfGroup(id: string): ShelfGroup {
  if (START.has(id)) return "start";
  if (id.startsWith("orbits_") || id.startsWith("streak_")) return "orbits";
  if (id.startsWith("cards_")) return "words";
  if (id.startsWith("flashcards_")) return "training";
  if (id.startsWith("quiz_") || id.startsWith("perfect_")) return "quiz";
  return "special";
}

/** Раскладка по группам в порядке полки; пустые группы не показываем */
export function byShelf<T extends { id: string; group?: ShelfGroup }>(items: readonly T[]): { group: ShelfGroup; items: T[] }[] {
  return SHELF_GROUPS.map((group) => ({ group, items: items.filter((i) => (i.group ?? shelfGroup(i.id)) === group) })).filter(
    (g) => g.items.length > 0,
  );
}

interface Progress {
  current: number;
  target: number;
  percentage: number;
}

/** «Почти получено»: закрытые медали со шкалой, до которых ближе всего. Разовые (ночная тренировка…) не берём —
 *  у них нет «ещё чуть-чуть», а нулевые ничего не обещают */
export function closest<T extends { id: string }>(
  items: readonly T[],
  unlocked: readonly string[],
  progressOf: (item: T) => Progress,
  count = 3,
): { item: T; progress: Progress }[] {
  return items
    .filter((i) => !unlocked.includes(i.id))
    .map((item) => ({ item, progress: progressOf(item) }))
    .filter(({ progress }) => progress.target > 1 && progress.current > 0 && progress.percentage < 100)
    .sort((a, b) => b.progress.percentage - a.progress.percentage)
    .slice(0, count);
}
