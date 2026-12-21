// Сколько слов и наборов человек уже начал учить — для медалей за слова и наборы.
// Медаль даёт опыт и капсулы, а готовый набор Kolo добавляется одним нажатием, поэтому считаем
// только слова, которые хоть раз были в тренировке (docs/specs/05-ready-sets.md, «Медали»).
// Данные — как лежат в Firestore: даты могут быть Timestamp, null или отсутствовать.

interface SrsLike {
  totalReviews?: number;
  lastReviewed?: unknown;
  repetitions?: number;
  interval?: number;
}

export interface CardLike {
  srsData?: SrsLike | null;
}

// Слово начато, если его хоть раз оценили. isNewCard из srs.ts не годится: после «Не знаю» интервал
// остаётся 0. У старых карточек может не быть totalReviews — тогда смотрим на дату и интервал
export function isStartedCard(card: CardLike | null | undefined): boolean {
  const s = card?.srsData;
  if (!s) return false;
  return (s.totalReviews ?? 0) > 0 || s.lastReviewed != null || (s.repetitions ?? 0) > 0 || (s.interval ?? 0) > 0;
}

export interface CardCounts {
  allCards: number; // все карточки — для проверки правдоподобия тренировки
  startedCards: number; // начатые слова — медали за слова
  startedSets: number; // наборы, где начато хоть одно слово, — медали за 3 и 5 наборов
}

// Карточки набора лежат в базе одним из двух видов (docs/specs/11-database.md, шаг 20): массивом — как было
// всегда, или картой { "<id>": { …карточка, pos } } — так набор будет записываться с 0.5.8, по одной карточке.
// Читать оба вида учатся заранее, в 0.5.7: вкладка, открытая до выпуска с записью карты, иначе упала бы на
// таком наборе. Здесь — единственное место, где разбирают поле cards; им пользуются и сервер, и клиент.
// В карте порядка нет: его хранит pos (порядок добавления), при равенстве — id
export function cardsOf(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "object") return [];
  return Object.entries(raw as Record<string, unknown>)
    .filter((e): e is [string, Record<string, unknown>] => Boolean(e[1]) && typeof e[1] === "object")
    .map(([id, value]) => {
      const { pos, ...card } = value;
      return { pos: typeof pos === "number" ? pos : Number.MAX_SAFE_INTEGER, id, card: { ...card, id: typeof card.id === "string" ? card.id : id } };
    })
    .sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((e) => e.card);
}

// Обратно: массив карточек → карта с pos по порядку в массиве. Пригодится записи карты в 0.5.8
export function toCardMap<T extends { id: string }>(cards: readonly T[]): Record<string, T & { pos: number }> {
  const map: Record<string, T & { pos: number }> = {};
  cards.forEach((card, pos) => {
    map[card.id] = { ...card, pos };
  });
  return map;
}

export function countCards(sets: readonly ({ cards?: unknown } | null | undefined)[]): CardCounts {
  const counts: CardCounts = { allCards: 0, startedCards: 0, startedSets: 0 };
  for (const set of sets) {
    const cards = cardsOf(set?.cards) as CardLike[];
    const started = cards.filter(isStartedCard).length;
    counts.allCards += cards.length;
    counts.startedCards += started;
    if (started > 0) counts.startedSets += 1;
  }
  return counts;
}
