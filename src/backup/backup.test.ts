import { describe, expect, it } from "vitest";
import type { Card, Collection, Folder, SRSData } from "../types";
import { BackupError, buildBackup, parseBackup, planRestore, restoreConflicts } from "./backup";

// Шаг 19 (docs/specs/06-audit-fixes.md): экспорт → импорт = то же самое, до последнего поля.
// Required<> — если у набора, карточки или папки появится новое поле, этот тест не соберётся, пока его не
// добавят сюда, а значит, и в разбор копии.
const srs: Required<SRSData> = {
  easinessFactor: 2.36,
  interval: 6,
  repetitions: 2,
  nextReview: new Date("2026-12-25T08:00:00.000Z"),
  lastReviewed: new Date("2026-12-19T08:00:00.000Z"),
  totalReviews: 5,
  correctReviews: 4,
  introducedAt: new Date("2026-12-10T09:30:00.000Z"),
};

const card: Required<Card> = {
  id: "card-1",
  word: "молоко́",
  translation: "milk",
  explanation: "Белый напиток.",
  example: "Я пью молоко́.",
  partOfSpeech: "noun",
  srsData: srs,
  createdAt: new Date("2026-12-10T09:00:00.000Z"),
  explanationNative: "White drink from a cow.",
  presetCardId: "ru-a1-food-3",
};

const full: Required<Collection> = {
  id: "set-1",
  name: "Еда",
  language: "ru-RU",
  cards: [card],
  createdAt: new Date("2026-12-10T09:00:00.000Z"),
  lastStudied: new Date("2026-12-19T08:00:00.000Z"),
  isFavorite: true,
  order: 3,
  folderId: "folder-1",
  courseId: "ru",
  preset: { id: "ru-a1-food", version: 2, lang: "en" },
  sharedFrom: "link-1",
};

const folder: Required<Folder> = {
  id: "folder-1",
  name: "Кухня",
  color: "#22C55E",
  createdAt: new Date("2026-12-01T10:00:00.000Z"),
  courseId: "ru",
};

const bare: Collection = {
  id: "set-2",
  name: "Мой набор",
  language: "nb-NO",
  cards: [],
  createdAt: new Date("2026-11-01T10:00:00.000Z"),
};

describe("резервная копия", () => {
  it("экспорт → импорт возвращает каждое поле набора, карточки и папки", () => {
    const json = buildBackup([full, bare], [folder, { ...folder, id: "folder-unused" }]);
    const back = parseBackup(json);
    expect(back.collections).toEqual([full, bare]);
    // Папка без наборов из копии в файл не идёт
    expect(back.folders).toEqual([folder]);
  });

  it("читает старые файлы: массив наборов и один набор", () => {
    expect(parseBackup(JSON.stringify([full])).collections).toEqual([full]);
    expect(parseBackup(JSON.stringify(full)).collections).toEqual([full]);
  });

  it("не копию Kolo отклоняет", () => {
    expect(() => parseBackup("не json")).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ hello: 1 }))).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify([]))).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify([{ name: "без карточек" }]))).toThrow(BackupError);
  });

  it("лишние поля из файла в набор не попадают", () => {
    const back = parseBackup(JSON.stringify([{ ...bare, hacked: true, cards: [{ ...card, evil: 1 }] }]));
    expect(back.collections[0]).not.toHaveProperty("hacked");
    expect(back.collections[0].cards[0]).not.toHaveProperty("evil");
  });

  it("недостающее в старой карточке заполняет расписанием нового слова", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const back = parseBackup(JSON.stringify([{ name: "Старый", cards: [{ word: "hei", translation: "привет" }] }]), now);
    const c = back.collections[0].cards[0];
    expect(c.srsData).toEqual({ easinessFactor: 2.5, interval: 0, repetitions: 0, nextReview: now });
    expect(c.createdAt).toEqual(now);
  });
});

describe("восстановление", () => {
  const backup = { collections: [full, bare], folders: [folder] };
  const copyName = (n: string) => `${n} (копия)`;
  let n = 0;
  const newId = () => `new-${++n}`;

  it("набор, который уже есть, — вопрос", () => {
    expect(restoreConflicts(backup, ["set-1", "other"]).map((c) => c.id)).toEqual(["set-1"]);
  });

  it("«добавить» не трогает живой набор: совпавший id становится копией", () => {
    const plan = planRestore(backup, { collectionIds: ["set-1"], folderIds: [] }, "add", copyName, newId);
    expect(plan.collections[0]).toEqual({ ...full, id: "new-1", name: "Еда (копия)" });
    expect(plan.collections[1]).toEqual(bare);
    expect(plan.folders).toEqual([folder]);
  });

  it("«заменить» пишет набор с прежним id, а папку, которая уже есть, не дублирует", () => {
    const plan = planRestore(backup, { collectionIds: ["set-1"], folderIds: ["folder-1"] }, "replace", copyName, newId);
    expect(plan.collections).toEqual([full, bare]);
    expect(plan.folders).toEqual([]);
  });

  it("один id дважды в файле не затирает сам себя", () => {
    const twice = { collections: [bare, { ...bare, name: "Второй" }], folders: [] };
    const plan = planRestore(twice, { collectionIds: [], folderIds: [] }, "replace", copyName, () => "fresh");
    expect(plan.collections.map((c) => c.id)).toEqual(["set-2", "fresh"]);
  });
});
