import { describe, expect, it } from "vitest";
import { Card, Collection, KnowledgeLevel } from "../types";
import { updateSRSData } from "../utils/srs";
import { answer, isFinished, PlanCard, SessionState, startSession, summarize } from "./plan";
import { packSession, parseSaved, restoreSession, strengthsOf } from "./saved";

const now = new Date(2026, 10, 12, 12);
const later = new Date(2026, 10, 12, 18);
const daysAgo = (n: number) => new Date(2026, 10, 12 - n, 12);

const card = (id: string, over: Partial<Card["srsData"]> = {}): Card => ({
  id,
  word: `w-${id}`,
  translation: `t-${id}`,
  explanation: "",
  example: "",
  partOfSpeech: "",
  createdAt: daysAgo(30),
  srsData: { easinessFactor: 2.5, interval: 0, repetitions: 0, nextReview: daysAgo(30), ...over },
});
const due = (id: string) => card(id, { interval: 6, repetitions: 1, nextReview: daysAgo(1), lastReviewed: daysAgo(7) });
const set = (cards: Card[]): Collection => ({ id: "s1", name: "s1", language: "nb-NO", cards, createdAt: daysAgo(40) });
const plan = (c: Card, isNew: boolean): PlanCard => ({ key: `s1/${c.id}`, card: c, collectionId: "s1", isNew });
const yes = { kind: "type", result: "exact" } as const;

// Шесть слов к повторению, на два ответили; наборы — как после этих оценок
const start = () => {
  const cards = ["a", "b", "c", "d", "e", "f"].map(due);
  let state: SessionState = startSession(cards.map((c) => plan(c, false)), () => 0.9);
  const strength = strengthsOf(state);
  let stored = cards;
  for (let i = 0; i < 2; i++) {
    const r = answer(state, yes);
    state = r.state;
    stored = stored.map((c) => (c.id === r.effect!.cardId ? updateSRSData(c, r.effect!.level, now) : c));
  }
  const saved = parseSaved(JSON.stringify(packSession(state, { scope: "nb", sec: 40, streak: 2, best: 2, strength }, now)))!;
  return { state, stored, saved };
};
const opts = { scope: "nb", now: later, canListen: () => true };

describe("сессия Perigee переживает перезагрузку", () => {
  it("продолжается с того же слова, с серией и временем", () => {
    const { state, stored, saved } = start();
    const restored = restoreSession(saved, [set(stored)], opts)!;
    expect(restored.state.pos).toBe(state.pos);
    expect(restored.state.queue).toEqual(state.queue);
    expect(restored.meta).toMatchObject({ sec: 40, streak: 2, best: 2 });
    expect(restored.state.cards["s1/a"].card.srsData.nextReview).toBeInstanceOf(Date);
    // сила памяти — на начало сессии, а не после ответа: по ней итог считает «стали крепче»
    expect(restored.meta.strength["s1/a"]).toBe(saved.cards.find((c) => c.key === "s1/a")!.strength);
  });

  it("можно пройти до конца, слова посчитаны по разу", () => {
    const { stored, saved } = start();
    let s = restoreSession(saved, [set(stored)], opts)!.state;
    while (!isFinished(s)) s = answer(s, yes).state;
    expect(summarize(s)).toMatchObject({ cards: 6, done: 6, correctFirst: 6 });
  });

  it("другой день, курс или набор — не продолжаем", () => {
    const { stored, saved } = start();
    expect(restoreSession(saved, [set(stored)], { ...opts, now: new Date(2026, 10, 13, 8) })).toBeNull();
    expect(restoreSession(saved, [set(stored)], { ...opts, scope: "en" })).toBeNull();
  });

  it("слово удалили или повторили в другом режиме — выпадает, сделанное остаётся", () => {
    const { stored, saved } = start();
    const next = stored.filter((c) => c.id !== "c").map((c) => (c.id === "d" ? updateSRSData(c, KnowledgeLevel.KNOW, now) : c));
    const s = restoreSession(saved, [set(next)], opts)!.state;
    expect(Object.keys(s.cards).sort()).toEqual(["s1/a", "s1/b", "s1/e", "s1/f"]);
    expect(s.queue.every((step) => s.cards[step.key])).toBe(true);
    expect(s.pos).toBe(2);
  });

  it("впереди ничего не осталось — продолжать нечего", () => {
    const { stored, saved } = start();
    expect(restoreSession(saved, [set(stored.filter((c) => c.id === "a" || c.id === "b"))], opts)).toBeNull();
    expect(restoreSession(saved, [], opts)).toBeNull();
  });

  it("вопрос на слух без голоса становится выбором, а без вариантов — флэшкартой", () => {
    const { stored, saved } = start();
    const at = saved.pos;
    const listening = { ...saved, queue: saved.queue.map((q, i) => (i >= at && i < at + 2 ? { ...q, kind: "listen" as const, reverse: false } : q)) };
    const noOptions = { ...listening, ask: { ...listening.ask, [listening.queue[at + 1].key]: { word: false, translation: false } } };
    const s = restoreSession(noOptions, [set(stored)], { ...opts, canListen: () => false })!.state;
    expect(s.queue[at].kind).toBe("choice");
    expect(s.queue[at + 1].kind).toBe("flash");
    expect(restoreSession(noOptions, [set(stored)], opts)!.state.queue[at].kind).toBe("listen");
  });

  it("новое слово, с которым уже познакомили, но не проверили, остаётся новым", () => {
    const cards = ["x", "y", "z"].map((id) => card(id));
    let s = startSession(cards.map((c) => plan(c, true)), () => 0.9);
    s = answer(s, null).state;
    const saved = packSession(s, { scope: "nb", sec: 5, streak: 0, best: 0, strength: strengthsOf(s) }, now);
    expect(restoreSession(saved, [set(cards)], opts)!.state.pos).toBe(1);
  });

  it("битые и чужие данные — с начала", () => {
    expect(parseSaved(null)).toBeNull();
    expect(parseSaved("{oops")).toBeNull();
    expect(parseSaved("[]")).toBeNull();
    expect(parseSaved(JSON.stringify({ ...start().saved, v: 99 }))).toBeNull();
    expect(parseSaved(JSON.stringify({ ...start().saved, queue: null }))).toBeNull();
  });
});
