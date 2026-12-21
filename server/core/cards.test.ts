import { describe, expect, it } from "vitest";
import { AchievementType } from "../../src/types";
import { cardsOf, countCards, isStartedCard, toCardMap } from "./cards";
import { publicSet } from "./shareLinks";
import { dueCount } from "./push";
import { collectionAchievements } from "./session";

const fresh = { srsData: { easinessFactor: 2.5, interval: 0, repetitions: 0, nextReview: {}, lastReviewed: null } };
const dontKnow = { srsData: { interval: 0, repetitions: 0, totalReviews: 1, lastReviewed: { seconds: 1 } } };
const old = { srsData: { interval: 3, repetitions: 1 } }; // до totalReviews и lastReviewed

describe("isStartedCard", () => {
  it("новое слово не начато, даже если в базе lastReviewed: null", () => {
    expect(isStartedCard(fresh)).toBe(false);
    expect(isStartedCard({})).toBe(false);
    expect(isStartedCard(null)).toBe(false);
  });

  it("слово начато после первой оценки, в том числе «Не знаю» (интервал 0)", () => {
    expect(isStartedCard(dontKnow)).toBe(true);
  });

  it("старые карточки без totalReviews — по интервалу", () => {
    expect(isStartedCard(old)).toBe(true);
  });
});

describe("countCards", () => {
  it("все карточки, начатые слова и начатые наборы", () => {
    const counts = countCards([{ cards: [fresh, dontKnow, old] }, { cards: [fresh, fresh] }, { cards: [] }, undefined, {}]);
    expect(counts).toEqual({ allCards: 5, startedCards: 2, startedSets: 1 });
  });
});

describe("медали за слова и наборы — только за начатое", () => {
  const state = { achievements: [] };

  it("готовый уровень без единой тренировки: медаль только за первый набор", () => {
    const sets = Array.from({ length: 16 }, () => ({ cards: Array.from({ length: 20 }, () => fresh) }));
    const counts = countCards(sets);
    const unlocked = collectionAchievements(state, {
      cardsInSession: 0,
      totalCards: counts.startedCards,
      collectionsCount: counts.startedSets,
      hasCollection: sets.length > 0,
    });
    expect(unlocked).toEqual([AchievementType.FIRST_COLLECTION]);
  });

  it("начатые слова в трёх наборах — медали за 10 слов и 3 набора", () => {
    const sets = [0, 1, 2].map(() => ({ cards: [dontKnow, dontKnow, dontKnow, dontKnow, fresh] }));
    const counts = countCards(sets);
    const unlocked = collectionAchievements(state, {
      cardsInSession: 0,
      totalCards: counts.startedCards,
      collectionsCount: counts.startedSets,
      hasCollection: true,
    });
    expect(unlocked).toEqual(expect.arrayContaining([AchievementType.FIRST_COLLECTION, AchievementType.CARDS_10, AchievementType.COLLECTIONS_3]));
    expect(unlocked).not.toContain(AchievementType.CARDS_25);
  });
});

// Карточки массивом и картой (docs/specs/11-database.md, шаг 20): с 0.5.7 читаются оба вида
describe("cardsOf — массив и карта", () => {
  const list = [
    { id: "b", word: "to" },
    { id: "a", word: "en" },
    { id: "c", word: "tre" },
  ];

  it("массив отдаётся как есть, пустое и чужое — пустым списком", () => {
    expect(cardsOf(list)).toBe(list);
    expect(cardsOf(undefined)).toEqual([]);
    expect(cardsOf(null)).toEqual([]);
    expect(cardsOf("cards")).toEqual([]);
  });

  it("массив → карта → массив: тот же порядок, без pos", () => {
    const map = toCardMap(list);
    expect(map.a.pos).toBe(1);
    expect(cardsOf(map)).toEqual(list);
  });

  it("порядок в карте — по pos, а не по ключам; без pos — в конце, по id", () => {
    const map = { z: { word: "z", pos: 0 }, y: { word: "y" }, x: { word: "x" }, w: { word: "w", pos: 1 } };
    expect(cardsOf(map).map((c) => c.word)).toEqual(["z", "w", "x", "y"]);
  });

  it("id карточки — из ключа, если в самой карточке его нет; пустые значения пропускаются", () => {
    expect(cardsOf({ k1: { word: "hei", pos: 0 }, k2: null })).toEqual([{ word: "hei", id: "k1" }]);
  });

  it("медали, набор по ссылке и напоминания считают набор-карту так же, как массив", () => {
    const started = { srsData: { totalReviews: 2, interval: 1, repetitions: 1, nextReview: new Date("2026-12-01T10:00:00Z"), lastReviewed: new Date("2026-11-30T10:00:00Z") } };
    const cards = [
      { id: "1", word: "en", translation: "one", ...started },
      { id: "2", word: "to", translation: "two" },
    ];
    const asMap = { cards: toCardMap(cards) };
    expect(countCards([asMap])).toEqual(countCards([{ cards }]));
    expect(publicSet(asMap).cards.map((c) => c.word)).toEqual(["en", "to"]);
    const now = new Date("2026-12-02T12:00:00Z");
    expect(dueCount([asMap], now, "UTC")).toBe(dueCount([{ cards }], now, "UTC"));
    expect(dueCount([asMap], now, "UTC")).toBe(1);
  });
});
