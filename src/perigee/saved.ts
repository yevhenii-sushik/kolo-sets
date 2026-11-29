import { Collection } from "../types";
import { localDateKey } from "../utils/progress";
import { isDueAt, isNewCard, memoryStrength } from "../utils/srs";
import { PlanCard, SessionState, Step } from "./plan";

// Сессия Perigee переживает перезагрузку (docs/specs/06-audit-fixes.md, шаг 11): iOS выгружает PWA из памяти,
// и начатое пропадало. Храним на устройстве, до конца дня, одну сессию на человека. Сами карточки не храним —
// берём свежие из наборов: за это время слово могли поправить, удалить или повторить в другом режиме.

const VERSION = 1;

export interface SavedSession {
  v: number;
  scope: string; // курс или набор (?set=)
  day: string;
  sec: number; // сколько уже занимались
  streak: number;
  best: number;
  cards: { key: string; isNew: boolean; strength: number }[]; // strength — сила памяти в начале: для итога «стали крепче»
  queue: Step[];
  pos: number;
  nextId: number;
  progress: SessionState["progress"];
  retries: SessionState["retries"];
  canChoose: boolean;
  ask: SessionState["ask"];
}

export interface SessionMeta {
  scope: string;
  sec: number;
  streak: number;
  best: number;
  strength: Record<string, number>;
}

export interface RestoredSession {
  state: SessionState;
  meta: SessionMeta;
}

/** Сила памяти каждого слова на начало сессии */
export const strengthsOf = (state: SessionState): Record<string, number> =>
  Object.fromEntries(Object.values(state.cards).map((c) => [c.key, memoryStrength(c.card)]));

export function packSession(state: SessionState, meta: SessionMeta, now: Date): SavedSession {
  return {
    v: VERSION,
    scope: meta.scope,
    day: localDateKey(now),
    sec: meta.sec,
    streak: meta.streak,
    best: meta.best,
    cards: Object.values(state.cards).map((c) => ({ key: c.key, isNew: c.isNew, strength: meta.strength[c.key] ?? 0 })),
    queue: state.queue,
    pos: state.pos,
    nextId: state.nextId,
    progress: state.progress,
    retries: state.retries,
    canChoose: state.canChoose,
    ask: state.ask,
  };
}

// Данные с устройства: могли остаться от другой версии или испортиться
export function parseSaved(raw: string | null): SavedSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SavedSession;
    const isMap = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
    const ok =
      isMap(s) &&
      s.v === VERSION &&
      typeof s.scope === "string" &&
      typeof s.day === "string" &&
      [s.sec, s.streak, s.best, s.pos, s.nextId].every((n) => typeof n === "number" && n >= 0) &&
      Array.isArray(s.cards) &&
      Array.isArray(s.queue) &&
      [s.progress, s.retries, s.ask].every(isMap);
    return ok ? s : null;
  } catch {
    return null;
  }
}

/**
 * Продолжить сохранённую сессию. null — нечего: другой день, другой курс или набор, слов не осталось.
 * Выпадают удалённые слова и те, что за это время повторили в другом режиме: вторая оценка за день испортила бы
 * расписание. Вопрос на слух без голоса становится выбором.
 */
export function restoreSession(
  saved: SavedSession,
  collections: Collection[],
  { scope, now, canListen }: { scope: string; now: Date; canListen: (pc: PlanCard) => boolean },
): RestoredSession | null {
  if (saved.scope !== scope || saved.day !== localDateKey(now)) return null;
  const fresh = new Map(collections.flatMap((col) => col.cards.map((card) => [`${col.id}/${card.id}`, { card, collectionId: col.id }])));

  const cards: SessionState["cards"] = {};
  const strength: Record<string, number> = {};
  for (const { key, isNew, strength: before } of saved.cards) {
    const found = fresh.get(key);
    if (!found) continue;
    const waiting = isNew ? isNewCard(found.card) : isDueAt(found.card, now);
    if (!saved.progress[key]?.done && !waiting) continue;
    cards[key] = { key, isNew, ...found };
    strength[key] = before;
  }

  const passed = saved.queue.slice(0, saved.pos).filter((step) => cards[step.key]);
  const ahead = saved.queue
    .slice(saved.pos)
    .filter((step) => cards[step.key])
    .map((step): Step => {
      if (step.kind !== "listen" || canListen(cards[step.key])) return step;
      return saved.canChoose && saved.ask[step.key]?.translation ? { ...step, kind: "choice", reverse: false } : { ...step, kind: "flash", reverse: true };
    });
  if (passed.length === 0 || ahead.length === 0) return null;

  const only = <T,>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).filter(([key]) => cards[key]));
  return {
    state: {
      cards,
      queue: [...passed, ...ahead],
      pos: passed.length,
      nextId: saved.nextId,
      progress: only(saved.progress),
      retries: only(saved.retries),
      canChoose: saved.canChoose,
      ask: only(saved.ask),
    },
    meta: { scope, sec: saved.sec, streak: saved.streak, best: saved.best, strength },
  };
}

const storageKey = (uid: string) => `kolo_perigee_session_${uid}`;

export function readSaved(uid: string): SavedSession | null {
  try {
    return parseSaved(localStorage.getItem(storageKey(uid)));
  } catch {
    return null;
  }
}

export function writeSaved(uid: string, saved: SavedSession | null) {
  try {
    if (saved) localStorage.setItem(storageKey(uid), JSON.stringify(saved));
    else localStorage.removeItem(storageKey(uid));
  } catch {
    // Хранилище недоступно — сессия просто не переживёт перезагрузку
  }
}
