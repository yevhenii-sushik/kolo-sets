// «Уже близко» на главной (docs/specs/16-home.md, вариант В): до каких наград ближе всего. Только то, что уже
// посчитал сервер (опыт) или считает профиль (медали), — без прогноза «сколько даст сессия»: награды считает
// сервер, а обещание наугад было бы неправдой. Орбиты здесь нет: рядом стоит карточка недели с днями и
// «ещё N дня — и орбита замкнута», строка повторяла бы её

export type AheadRow =
  // Уровень: каждый новый уровень даёт капсулу
  | { kind: "level"; left: number; level: number; done: number; target: number }
  // Медаль со шкалой, ближайшая из ещё не полученных (closest в progression/medalShelf.ts)
  | { kind: "medal"; id: string; icon?: string; done: number; target: number };

export interface AheadInput {
  xp?: { level: number; into: number; next: number } | null;
  medal?: { id: string; icon?: string; current: number; target: number } | null;
}

export function rewardsAhead({ xp, medal }: AheadInput): AheadRow[] {
  const rows: AheadRow[] = [];
  if (xp && xp.next > 0) {
    rows.push({ kind: "level", left: Math.max(1, xp.next - xp.into), level: xp.level + 1, done: xp.into, target: xp.next });
  }
  if (medal && medal.target > 0 && medal.current < medal.target) {
    rows.push({ kind: "medal", id: medal.id, icon: medal.icon, done: medal.current, target: medal.target });
  }
  // Сначала то, что ближе к цели
  return rows.sort((a, b) => b.done / b.target - a.done / a.target);
}
