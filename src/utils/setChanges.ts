// Что изменилось в наборе между двумя его версиями в этой вкладке — в базу пишется только это, по одной карточке
// (docs/specs/11-database.md, шаг 20). Сравниваем свои версии, а не с базой: копия в памяти бывает старше базы
// (слово добавили на другом устройстве, оценку поставили там же), и сравнение с базой стёрло бы чужое или вернуло
// старую оценку. Карточка без явного удаления в этой вкладке никогда не удаляется.
// Без импортов Firebase: запись — src/firebase/firestore.ts (saveCollectionChanges)
import type { Collection } from "../types";

export interface SetChanges {
  whole: boolean; // набор новый для этой вкладки — пишется целиком
  cards: Set<string>; // добавленные и изменённые карточки
  deleted: Set<string>; // удалённые в этой вкладке
  meta: Set<string>; // поля набора, кроме карточек
  order: boolean; // карточки переставили (docs/specs/15-words-tab.md, 2.2): места (pos) пересчитывает запись
}

// Значение для сравнения: даты (Date и Timestamp) — числом, ключи — по порядку, undefined не учитывается
function plain(v: unknown): unknown {
  if (v instanceof Date) return { $t: v.getTime() };
  if (v && typeof v === "object") {
    const t = v as { toMillis?: () => number };
    if (typeof t.toMillis === "function") return { $t: t.toMillis() };
    if (Array.isArray(v)) return v.map(plain);
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = plain(x);
    }
    return out;
  }
  return v;
}

export const canon = (v: unknown): string => JSON.stringify(plain(v)) ?? "";

export function diffSets(prev: Collection | undefined, next: Collection): SetChanges {
  const changes: SetChanges = { whole: !prev, cards: new Set(), deleted: new Set(), meta: new Set(), order: false };
  if (!prev) return changes;
  const before = new Map(prev.cards.map((c) => [c.id, c]));
  for (const card of next.cards) {
    const old = before.get(card.id);
    if (!old || (old !== card && canon(old) !== canon(card))) changes.cards.add(card.id);
    before.delete(card.id);
  }
  for (const id of before.keys()) changes.deleted.add(id);
  // Переставили ли карточки: порядок тех, что есть в обеих версиях. Новая в конце и удалённая — не перестановка
  const inNext = new Set(next.cards.map((c) => c.id));
  const inPrev = new Set(prev.cards.map((c) => c.id));
  const was = prev.cards.filter((c) => inNext.has(c.id)).map((c) => c.id);
  const now = next.cards.filter((c) => inPrev.has(c.id)).map((c) => c.id);
  changes.order = was.some((id, i) => id !== now[i]);
  const a = prev as unknown as Record<string, unknown>;
  const b = next as unknown as Record<string, unknown>;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key !== "cards" && canon(a[key]) !== canon(b[key])) changes.meta.add(key);
  }
  return changes;
}

export function mergeChanges(a: SetChanges | undefined, b: SetChanges | undefined): SetChanges {
  return {
    whole: Boolean(a?.whole || b?.whole),
    cards: new Set([...(a?.cards ?? []), ...(b?.cards ?? [])]),
    deleted: new Set([...(a?.deleted ?? []), ...(b?.deleted ?? [])]),
    meta: new Set([...(a?.meta ?? []), ...(b?.meta ?? [])]),
    order: Boolean(a?.order || b?.order),
  };
}

export const hasChanges = (c: SetChanges) => c.whole || c.cards.size > 0 || c.deleted.size > 0 || c.meta.size > 0 || c.order;

// Новые места (pos) карточек после перестановки (docs/specs/15-words-tab.md, 2.2). order — карточки по порядку
// на экране, positions — их места в базе, nextPos — первое свободное место в конце. Пишем как можно меньше:
// карточки самой длинной цепочки, где места уже идут по возрастанию, остаются на месте, остальные встают между
// соседями дробным pos (одна перестановка — одна запись). В начало — перед первой, в конец — после всех.
// Если между соседями места не осталось (дробь исчерпалась) — нумеруем весь набор заново 0, 1, 2…
// Возвращает только карточки, чьё место поменялось или которого ещё не было
export function placeCards(order: readonly string[], positions: ReadonlyMap<string, number>, nextPos: number): Map<string, number> {
  const known = order.map((id) => positions.get(id));
  const stable = longestRising(known);
  const placed = new Map<string, number>();
  let tail = nextPos;
  for (let i = 0; i < order.length; ) {
    if (stable.has(i)) {
      i++;
      continue;
    }
    let end = i;
    while (end < order.length && !stable.has(end)) end++;
    const lo = i > 0 ? known[i - 1] : undefined; // сосед слева — в цепочке
    const hi = end < order.length ? known[end] : undefined;
    const m = end - i;
    for (let k = 0; k < m; k++) {
      const pos =
        lo !== undefined && hi !== undefined
          ? lo + ((hi - lo) * (k + 1)) / (m + 1)
          : hi !== undefined
            ? hi - (m - k)
            : tail++;
      placed.set(order[i + k], pos);
    }
    i = end;
  }
  const final = order.map((id) => placed.get(id) ?? (positions.get(id) as number));
  const rising = final.every((p, i) => Number.isFinite(p) && (i === 0 || p > final[i - 1]));
  if (rising) return placed;
  const renumbered = new Map<string, number>();
  order.forEach((id, i) => {
    if (positions.get(id) !== i) renumbered.set(id, i);
  });
  return renumbered;
}

// Индексы самой длинной строго возрастающей цепочки известных мест (за n·log n): эти карточки не трогаем
function longestRising(values: readonly (number | undefined)[]): Set<number> {
  const tails: number[] = []; // индекс конца лучшей цепочки каждой длины
  const parent = new Array<number>(values.length).fill(-1);
  values.forEach((v, i) => {
    if (v === undefined) return;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((values[tails[mid]] as number) < v) lo = mid + 1;
      else hi = mid;
    }
    parent[i] = lo > 0 ? tails[lo - 1] : -1;
    tails[lo] = i;
  });
  const chain = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = parent[i]) chain.add(i);
  return chain;
}
