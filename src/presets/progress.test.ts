import { describe, expect, it } from "vitest";
import type { Card, Collection } from "../types";
import { buildPresetCollection } from "./build";
import type { PresetSet } from "./levels";
import { levelProgress, presetProgress } from "./progress";

const presetCard = (id: string) => ({ id, word: id, partOfSpeech: "noun", explanation: "", example: "", translation: { ru: id } });
const greetings: PresetSet = { id: "nb-a1-greetings", course: "nb", level: "A1", topic: "greetings", version: 1, cards: ["hei", "takk", "ja"].map(presetCard) };
const numbers: PresetSet = { id: "nb-a1-numbers", course: "nb", level: "A1", topic: "numbers", version: 1, cards: ["en", "to"].map(presetCard) };
const now = new Date("2026-12-22T10:00:00Z");
const take = (set: PresetSet, extra: { folderId?: string } = {}) =>
  buildPresetCollection(set, { lang: "ru", name: set.topic, voice: "nb-NO", courseId: "nb", now, ...extra });
// Слово в работе с интервалом в днях: от 30 — крепкое
const studied = (card: Card, interval: number): Card => ({ ...card, srsData: { ...card.srsData, interval, repetitions: 3, nextReview: now } });

describe("presetProgress", () => {
  it("добавленный набор — его id и план; без своих наборов Kolo — пусто", () => {
    const col = take(greetings);
    const own: Collection = { id: "own", name: "Своё", language: "nb-NO", courseId: "nb", cards: [], createdAt: now };
    const map = presetProgress([own, col], now);
    expect([...map.keys()]).toEqual(["nb-a1-greetings"]);
    expect(map.get("nb-a1-greetings")).toMatchObject({ collectionId: col.id, started: 0, learned: false, plan: { total: 3, fresh: 3 } });
  });

  // Жалоба С3: набор удалили из «Моих наборов» — во вкладке «Наборы Kolo» он снова «+» (удаление убирает его из
  // тех же наборов в памяти, по которым считается вкладка: WordsPage, handleDeleteCollection)
  it("удалённый набор больше не считается добавленным — и из папки уровня тоже", () => {
    const a = take(greetings, { folderId: "a1-folder" });
    const b = take(numbers, { folderId: "a1-folder" });
    const after = [a, b].filter((c) => c.id !== a.id);
    expect(presetProgress(after, now).has(greetings.id)).toBe(false);
    expect(levelProgress([greetings, numbers], presetProgress(after, now))).toMatchObject({ added: 1 });
  });

  it("две копии одного набора: колода показывает ту, где учёба дальше", () => {
    const fresh = take(greetings);
    const learning = take(greetings);
    learning.cards = learning.cards.map((c, i) => (i === 0 ? studied(c, 3) : c));
    expect(presetProgress([fresh, learning], now).get(greetings.id)?.collectionId).toBe(learning.id);
    expect(presetProgress([learning, fresh], now).get(greetings.id)?.collectionId).toBe(learning.id);
  });

  it("выучен — только когда все слова крепкие; свои слова в наборе тоже в счёт", () => {
    const col = take(greetings);
    col.cards = col.cards.map((c) => studied(c, 30));
    expect(presetProgress([col], now).get(greetings.id)).toMatchObject({ learned: true, started: 3 });
    col.cards = [...col.cards, { ...col.cards[0], id: "mine", presetCardId: undefined, srsData: { ...col.cards[0].srsData, interval: 0 } }];
    expect(presetProgress([col], now).get(greetings.id)).toMatchObject({ learned: false, started: 3 });
  });
});

describe("levelProgress", () => {
  it("слова уровня в работе из всех слов уровня, добавленные наборы — отдельно", () => {
    const col = take(greetings);
    col.cards = col.cards.map((c, i) => (i < 2 ? studied(c, 1) : c));
    expect(levelProgress([greetings, numbers], presetProgress([col], now))).toEqual({ sets: 2, added: 1, words: 5, started: 2 });
  });

  it("лишние слова (тему сократили) не перекрывают размер набора", () => {
    const col = take(greetings);
    const extra = col.cards.map((c) => studied({ ...c, id: `${c.id}-2` }, 1));
    col.cards = [...col.cards.map((c) => studied(c, 1)), ...extra];
    expect(levelProgress([greetings], presetProgress([col], now)).started).toBe(3);
  });
});
