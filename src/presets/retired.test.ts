import { afterEach, describe, expect, it } from "vitest";
import { buildPresetCollection, syncPresetCollection } from "./build";
import { presetId, type PresetFile, type PresetLevel, type PresetSet } from "./levels";
import { RETIRED_TEXTS, textHash } from "./retired";

const FILES = import.meta.glob<PresetFile>("./*/*/*.json", { eager: true, import: "default" });
const byId = new Map(
  Object.entries(FILES).map(([path, file]) => {
    const [, course, level, topic] = path.match(/^\.\/([^/]+)\/([^/]+)\/([^/]+)\.json$/)!;
    return [presetId(course, level.toUpperCase() as PresetLevel, topic), file] as const;
  }),
);

describe("убранные тексты Kolo (решение 2026-12-23)", () => {
  it("каждая запись — существующая карточка, и в файле текст уже другой", () => {
    for (const [setId, cards] of Object.entries(RETIRED_TEXTS)) {
      const file = byId.get(setId);
      expect(file, setId).toBeDefined();
      for (const [cardId, fields] of Object.entries(cards)) {
        const card = file!.cards.find((c) => c.id === cardId);
        expect(card, `${setId}/${cardId}`).toBeDefined();
        for (const [field, hash] of Object.entries(fields)) {
          expect(textHash(card![field as "example" | "explanation"] ?? ""), `${setId}/${cardId}.${field}`).not.toBe(hash);
        }
      }
    }
  });

  describe("сверка добавленного набора", () => {
    const set: PresetSet = {
      id: "test-a1-retired",
      course: "nb",
      level: "A1",
      topic: "retired",
      version: 2,
      cards: [{ id: "hei", word: "hei", partOfSpeech: "interjection", explanation: "Ny forklaring.", example: "Hei!", translation: { en: "hi" } }],
    };
    const base = { lang: "en" as const, name: "Test", voice: "nb-NO", courseId: "nb", now: new Date("2026-12-23T10:00:00Z") };
    const added = buildPresetCollection(set, base);
    const old = { ...added, cards: [{ ...added.cards[0], example: "Gammelt eksempel.", explanation: "Gammel forklaring." }] };
    afterEach(() => {
      delete RETIRED_TEXTS[set.id];
    });

    it("старый текст Kolo меняется на текст из файла, расписание и id остаются", () => {
      RETIRED_TEXTS[set.id] = { hei: { example: textHash("Gammelt eksempel."), explanation: textHash("Gammel forklaring.") } };
      const next = syncPresetCollection(old, set);
      expect(next?.cards[0]).toEqual({ ...old.cards[0], example: "Hei!", explanation: "Ny forklaring." });
      expect(syncPresetCollection(next!, set)).toBeNull();
    });

    it("свой текст человека не трогаем", () => {
      RETIRED_TEXTS[set.id] = { hei: { example: textHash("Gammelt eksempel.") } };
      const own = { ...old, cards: [{ ...old.cards[0], example: "Mitt eget eksempel." }] };
      expect(syncPresetCollection(own, set)).toBeNull();
    });
  });
});
