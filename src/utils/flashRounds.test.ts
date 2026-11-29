import { describe, expect, it } from "vitest";
import { KnowledgeLevel } from "../types";
import { hasRounds, parseRoundHistory, parseRoundState, roundAt, roundsOf, roundTier } from "./flashRounds";

describe("roundAt", () => {
  it("маленький набор — целиком", () => {
    expect(roundAt(12, 0)).toEqual({ from: 0, to: 12 });
    expect(roundAt(24, 0)).toEqual({ from: 0, to: 24 }); // хвост из 4 не отдельный круг
    expect(hasRounds(24)).toBe(false);
  });

  it("большой — по 20 по порядку, короткий хвост присоединяется", () => {
    expect(roundAt(300, 0)).toEqual({ from: 0, to: 20 });
    expect(roundAt(300, 40)).toEqual({ from: 40, to: 60 });
    expect(roundAt(63, 40)).toEqual({ from: 40, to: 63 });
    expect(roundAt(70, 40)).toEqual({ from: 40, to: 60 });
    expect(hasRounds(25)).toBe(true);
  });

  it("позиция за концом набора (слова удалили) — с начала", () => {
    expect(roundAt(30, 40)).toEqual({ from: 0, to: 20 });
    expect(roundAt(30, -3)).toEqual({ from: 0, to: 20 });
  });
});

describe("где остановились посреди круга", () => {
  it("старая запись — просто число", () => {
    expect(parseRoundState("40")).toEqual({ pos: 40, done: {} });
    expect(parseRoundState("0")).toEqual({ pos: 0, done: {} });
  });

  it("оценки круга сохраняются, мусор отбрасывается", () => {
    const raw = JSON.stringify({ pos: 20, done: { a: KnowledgeLevel.KNOW, b: KnowledgeLevel.DONT_KNOW, c: "maybe", d: 3 } });
    expect(parseRoundState(raw)).toEqual({ pos: 20, done: { a: KnowledgeLevel.KNOW, b: KnowledgeLevel.DONT_KNOW } });
  });

  it("незачтённые оценки: помним, но не больше, чем оценок в круге; мусор отбрасываем", () => {
    const done = { a: KnowledgeLevel.KNOW, b: KnowledgeLevel.KNOW };
    expect(parseRoundState(JSON.stringify({ pos: 0, done, pending: { cards: 2, sec: 30 } })).pending).toEqual({ cards: 2, sec: 30 });
    expect(parseRoundState(JSON.stringify({ pos: 0, done, pending: { cards: 50, sec: 30 } })).pending).toEqual({ cards: 2, sec: 30 });
    for (const bad of [{ cards: 0, sec: 1 }, { cards: "2", sec: 1 }, { cards: 2, sec: -1 }, null, 7])
      expect(parseRoundState(JSON.stringify({ pos: 0, done, pending: bad })).pending).toBeUndefined();
    expect(parseRoundState(JSON.stringify({ pos: 0, done: {}, pending: { cards: 2, sec: 1 } })).pending).toBeUndefined();
  });

  it("пусто, битая строка или странное значение — с начала", () => {
    expect(parseRoundState(null)).toEqual({ pos: 0, done: {} });
    expect(parseRoundState("{oops")).toEqual({ pos: 0, done: {} });
    expect(parseRoundState(JSON.stringify({ pos: -5, done: [] }))).toEqual({ pos: 0, done: {} });
  });
});

describe("честный итог круга", () => {
  it("без трудных — «ни одного трудного», до половины — «хорошо идёт», больше — «хорошее начало»", () => {
    expect(roundTier(20, 0)).toBe("clean");
    expect(roundTier(20, 10)).toBe("good");
    expect(roundTier(20, 11)).toBe("start");
    expect(roundTier(3, 2)).toBe("start");
  });
});

describe("путь по набору и прошлый круг", () => {
  it("все круги набора, хвост присоединён к последнему", () => {
    expect(roundsOf(63)).toEqual([{ from: 0, to: 20 }, { from: 20, to: 40 }, { from: 40, to: 63 }]);
    expect(roundsOf(12)).toEqual([{ from: 0, to: 12 }]);
    expect(roundsOf(0)).toEqual([]);
  });

  it("история прошлых кругов: битые записи отбрасываются", () => {
    const raw = JSON.stringify({ "0": { to: 20, passed: 9, total: 20 }, "20": { to: 40, passed: "x" }, "40": null });
    expect(parseRoundHistory(raw)).toEqual({ "0": { to: 20, passed: 9, total: 20 } });
    expect(parseRoundHistory("[1,2]")).toEqual({});
    expect(parseRoundHistory(null)).toEqual({});
  });
});
