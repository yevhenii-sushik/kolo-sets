import { KnowledgeLevel } from "../types";

// Флэшкарты большого набора — кругами (docs/specs/perigee.md, «Большие наборы»). Размер набора не
// ограничиваем, а 300 карточек подряд никто честно не пройдёт: берём по 20 по порядку и помним, где
// остановились. Позиция — в localStorage: удобство одного устройства, а не данные аккаунта

export const ROUND_SIZE = 20;
const MIN_TAIL = 5; // хвост короче — присоединяем к кругу, а не оставляем на отдельный крошечный

export interface Round {
  from: number; // индекс первой карточки круга
  to: number; // индекс после последней
}

export function roundAt(total: number, offset: number): Round {
  const from = offset > 0 && offset < total ? offset : 0;
  let to = Math.min(from + ROUND_SIZE, total);
  if (total - to < MIN_TAIL) to = total;
  return { from, to };
}

// Набор больше одного круга — показываем диапазон и общий прогресс
export const hasRounds = (total: number) => roundAt(total, 0).to < total;

// Где остановились: начало круга и оценки, уже поставленные в нём. Ушёл посреди круга — вернёшься
// к оставшимся карточкам, а итог круга всё равно посчитает все (docs/specs/perigee.md, «Флэшкарты»)
export interface RoundState {
  pos: number;
  done: Record<string, KnowledgeLevel>; // id карточки → первая оценка в этом круге
  // Оценки этого круга, которые ещё не засчитаны, и время на них: 6 карточек сейчас и 4 потом вместе дают зачёт
  // (docs/specs/06-audit-fixes.md, шаг 11)
  pending?: Pending;
}

export interface Pending {
  cards: number;
  sec: number;
}

const EMPTY: RoundState = { pos: 0, done: {} };
const LEVELS = new Set<string>(Object.values(KnowledgeLevel));

// Не больше, чем оценок в круге: незачтённого не бывает больше сделанного
function parsePending(value: unknown, max: number): Pending | undefined {
  const { cards, sec } = (value ?? {}) as Record<string, unknown>;
  if (typeof cards !== "number" || typeof sec !== "number" || !(cards > 0) || !(sec >= 0) || max === 0) return undefined;
  return { cards: Math.min(Math.floor(cards), max), sec };
}

// Раньше хранили только число (позицию) — его тоже понимаем
export function parseRoundState(raw: string | null): RoundState {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value === "number") return value > 0 ? { pos: value, done: {} } : EMPTY;
    if (!value || typeof value !== "object") return EMPTY;
    const { pos, done, pending } = value as { pos?: unknown; done?: unknown; pending?: unknown };
    const clean: Record<string, KnowledgeLevel> = {};
    if (done && typeof done === "object") {
      for (const [id, level] of Object.entries(done)) if (LEVELS.has(level as string)) clean[id] = level as KnowledgeLevel;
    }
    const waiting = parsePending(pending, Object.keys(clean).length);
    return { pos: typeof pos === "number" && pos > 0 ? pos : 0, done: clean, ...(waiting ? { pending: waiting } : {}) };
  } catch {
    return EMPTY;
  }
}

const key = (collectionId: string) => `kolo_flash_pos_${collectionId}`;

export function readRoundState(collectionId: string): RoundState {
  try {
    return parseRoundState(localStorage.getItem(key(collectionId)));
  } catch {
    return EMPTY;
  }
}

export function saveRoundState(collectionId: string, state: RoundState) {
  try {
    if (state.pos > 0 || Object.keys(state.done).length > 0) localStorage.setItem(key(collectionId), JSON.stringify(state));
    else localStorage.removeItem(key(collectionId));
  } catch {
    // Хранилище недоступно — начнём с начала, ничего страшного
  }
}

// Честный итог круга: хвалим, только когда есть за что. Трудные — «Не знаю» и «Забылось»
export type RoundTier = "clean" | "good" | "start";

export function roundTier(total: number, hard: number): RoundTier {
  if (hard === 0) return "clean";
  return hard * 2 <= total ? "good" : "start";
}

// Все круги набора по порядку — для «пути по набору» в итогах
export function roundsOf(total: number): Round[] {
  const rounds: Round[] = [];
  for (let from = 0; from < total; ) {
    const round = roundAt(total, from);
    rounds.push(round);
    from = round.to;
  }
  return rounds;
}

// Итог прошлого прохода того же круга — чтобы показать, вспомнилось ли больше, чем в прошлый раз.
// Ключ — начало круга; если круг с тех пор сдвинулся (другой конец), сравнивать не с чем
export interface RoundResult {
  passed: number; // «Помню» и «Знаю»
  total: number;
}

type RoundHistory = Record<string, RoundResult & { to: number }>;

const lastKey = (collectionId: string) => `kolo_flash_last_${collectionId}`;

export function parseRoundHistory(raw: string | null): RoundHistory {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const clean: RoundHistory = {};
    for (const [from, r] of Object.entries(value as Record<string, unknown>)) {
      const { to, passed, total } = (r ?? {}) as Record<string, unknown>;
      if ([to, passed, total].every((n) => typeof n === "number" && n >= 0)) clean[from] = { to: to as number, passed: passed as number, total: total as number };
    }
    return clean;
  } catch {
    return {};
  }
}

const readHistory = (collectionId: string): RoundHistory => {
  try {
    return parseRoundHistory(localStorage.getItem(lastKey(collectionId)));
  } catch {
    return {};
  }
};

export function lastRoundResult(collectionId: string, round: Round): RoundResult | undefined {
  const last = readHistory(collectionId)[String(round.from)];
  return last && last.to === round.to ? { passed: last.passed, total: last.total } : undefined;
}

export function saveRoundResult(collectionId: string, round: Round, result: RoundResult) {
  try {
    const history = readHistory(collectionId);
    history[String(round.from)] = { to: round.to, ...result };
    localStorage.setItem(lastKey(collectionId), JSON.stringify(history));
  } catch {
    // Без хранилища просто не с чем будет сравнить
  }
}
