import { describe, expect, it } from "vitest";
import { isNewCard } from "../utils/srs";
import { buildPresetCollection, editCard, syncPresetCollection } from "./build";
import type { PresetSet } from "./levels";

const set: PresetSet = {
  id: "nb-a1-greetings",
  course: "nb",
  level: "A1",
  topic: "greetings",
  version: 3,
  cards: [
    {
      id: "hei",
      word: "hei",
      partOfSpeech: "interjection",
      explanation: "Vi sier det når vi møter noen.",
      explanationTr: { ru: "Обычное приветствие." },
      example: "Hei!",
      translation: { en: "hi", ru: "привет" },
    },
    { id: "takk", word: "takk", partOfSpeech: "interjection", explanation: "", example: "Takk!", translation: { en: "thanks" } },
  ],
};
const now = new Date("2026-11-22T10:00:00Z");
const base = { name: "Приветствия", voice: "nb-NO", courseId: "nb", now };

describe("buildPresetCollection", () => {
  it("обычный набор человека с отметкой, откуда он", () => {
    const col = buildPresetCollection(set, { ...base, lang: "ru" });
    expect(col).toMatchObject({ name: "Приветствия", language: "nb-NO", courseId: "nb", preset: { id: "nb-a1-greetings", version: 3, lang: "ru" } });
    expect(col.folderId).toBeUndefined();
    expect(col.cards.map((c) => c.presetCardId)).toEqual(["hei", "takk"]);
    expect(col.cards.every(isNewCard)).toBe(true);
  });

  it("перевод на выбранный язык, а если его нет — английский", () => {
    const col = buildPresetCollection(set, { ...base, lang: "ru" });
    expect(col.cards.map((c) => c.translation)).toEqual(["привет", "thanks"]);
  });

  it("свои id: один набор можно добавить в разные курсы, id не совпадут", () => {
    const a = buildPresetCollection(set, { ...base, lang: "en" });
    const b = buildPresetCollection(set, { ...base, lang: "en" });
    expect(a.id).not.toBe(b.id);
    expect(a.cards[0].id).not.toBe(b.cards[0].id);
  });

  it("createdAt идут по порядку и продолжаются со сдвигом — Perigee введёт слова по темам", () => {
    const first = buildPresetCollection(set, { ...base, lang: "en" });
    const second = buildPresetCollection(set, { ...base, lang: "en", offset: set.cards.length, folderId: "f1" });
    const times = [...first.cards, ...second.cards].map((c) => c.createdAt.getTime());
    expect(times).toEqual([...times].sort((x, y) => x - y));
    expect(new Set(times).size).toBe(times.length);
    expect(second.folderId).toBe("f1");
  });
});

// Объяснение на родном языке (docs/specs/15-words-tab.md, С5)
describe("объяснение на родном языке", () => {
  it("переходит в карточку, если набор переведён на этот язык", () => {
    const ru = buildPresetCollection(set, { ...base, lang: "ru" });
    expect(ru.cards.map((c) => c.explanationNative)).toEqual(["Обычное приветствие.", undefined]);
    expect("explanationNative" in ru.cards[1]).toBe(false);
    const en = buildPresetCollection(set, { ...base, lang: "en" });
    expect(en.cards.some((c) => "explanationNative" in c)).toBe(false);
  });

  it("уже добавленный набор догоняет файл по presetCardId, расписание и текст не трогаем", () => {
    const old = buildPresetCollection({ ...set, cards: set.cards.map(({ explanationTr: _x, ...c }) => c) }, { ...base, lang: "ru" });
    const studied = {
      ...old,
      cards: [
        { ...old.cards[0], word: "hei!", srsData: { ...old.cards[0].srsData, repetitions: 3, interval: 6 } },
        old.cards[1],
        { ...old.cards[1], id: "own", presetCardId: undefined },
      ],
    };
    const next = syncPresetCollection(studied, set);
    expect(next?.cards[0]).toEqual({ ...studied.cards[0], explanationNative: "Обычное приветствие." });
    expect(next?.cards[1]).toBe(studied.cards[1]);
    expect(next?.cards[2]).toBe(studied.cards[2]);
    expect(next?.preset).toEqual(studied.preset);
    // Повторный проход ничего не меняет — записи не будет
    expect(syncPresetCollection(next!, set)).toBeNull();
  });

  it("другой набор, набор на другом языке и свой набор не трогаем", () => {
    const en = buildPresetCollection(set, { ...base, lang: "en" });
    expect(syncPresetCollection(en, set)).toBeNull();
    const ru = buildPresetCollection(set, { ...base, lang: "ru" });
    expect(syncPresetCollection(ru, { ...set, id: "nb-a1-other" })).toBeNull();
    expect(syncPresetCollection({ ...ru, preset: undefined }, set)).toBeNull();
  });

  // С5б: русское объяснение — перевод объяснения Kolo; к своему тексту человека оно не подходит
  it("своё объяснение — без русского: сверка его не возвращает, а текст Kolo — возвращает", () => {
    const ru = buildPresetCollection(set, { ...base, lang: "ru" });
    const own = { ...ru, cards: [{ ...ru.cards[0], explanation: "Mitt eget." }, ru.cards[1]] };
    const next = syncPresetCollection(own, set);
    expect("explanationNative" in next!.cards[0]).toBe(false);
    expect(next!.cards[0].explanation).toBe("Mitt eget.");
    expect(syncPresetCollection(next!, set)).toBeNull();
    const back = { ...next!, cards: [{ ...next!.cards[0], explanation: " Vi sier det når vi møter noen. " }, next!.cards[1]] };
    expect(syncPresetCollection(back, set)?.cards[0].explanationNative).toBe("Обычное приветствие.");
  });

  it("правка объяснения на месте убирает русское, правка слова или перевода — нет", () => {
    const card = buildPresetCollection(set, { ...base, lang: "ru" }).cards[0];
    const fields = { word: card.word, translation: card.translation, explanation: card.explanation, example: card.example, partOfSpeech: card.partOfSpeech };
    expect(editCard(card, { ...fields, word: "hei!", translation: "здравствуй" }).explanationNative).toBe("Обычное приветствие.");
    const edited = editCard(card, { ...fields, explanation: "Noe annet." });
    expect("explanationNative" in edited).toBe(false);
    expect(edited).toMatchObject({ id: card.id, explanation: "Noe annet.", presetCardId: "hei" });
  });

  it("убранное из файла объяснение уходит и из карточки", () => {
    const ru = buildPresetCollection(set, { ...base, lang: "ru" });
    const next = syncPresetCollection(ru, { ...set, cards: set.cards.map(({ explanationTr: _x, ...c }) => c) });
    expect(next?.cards.some((c) => "explanationNative" in c)).toBe(false);
  });
});
