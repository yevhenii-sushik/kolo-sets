import { describe, expect, it } from "vitest";
import type { Card, Collection } from "../types";
import { canon, diffSets, hasChanges, mergeChanges } from "./setChanges";
import { initialSRS } from "./srs";

const card = (id: string, word = id): Card => ({
  id,
  word,
  translation: `${word}-t`,
  explanation: "",
  example: "",
  partOfSpeech: "",
  createdAt: new Date("2026-12-01T10:00:00Z"),
  srsData: initialSRS(new Date("2026-12-01T10:00:00Z")),
});
const set = (cards: Card[], extra: Partial<Collection> = {}): Collection => ({
  id: "s1",
  name: "Set",
  language: "nb-NO",
  cards,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  ...extra,
});

describe("diffSets — только то, что поменяли в этой вкладке", () => {
  it("новый набор пишется целиком", () => {
    expect(diffSets(undefined, set([card("a")])).whole).toBe(true);
  });

  it("оценка одной карточки — одна карточка и дата занятия", () => {
    const a = card("a");
    const b = card("b");
    const rated = { ...b, srsData: { ...b.srsData, interval: 1, repetitions: 1 } };
    const d = diffSets(set([a, b]), set([a, rated], { lastStudied: new Date() }));
    expect([...d.cards]).toEqual(["b"]);
    expect([...d.deleted]).toEqual([]);
    expect([...d.meta]).toEqual(["lastStudied"]);
  });

  it("копия без изменений (новый объект, те же данные) — не изменение", () => {
    const a = card("a");
    expect(hasChanges(diffSets(set([a]), set([{ ...a, srsData: { ...a.srsData } }])))).toBe(false);
  });

  it("добавленная и удалённая карточки", () => {
    const d = diffSets(set([card("a"), card("b")]), set([card("a"), card("c")]));
    expect([...d.cards]).toEqual(["c"]);
    expect([...d.deleted]).toEqual(["b"]);
  });

  it("убранное поле набора (папка) — тоже изменение", () => {
    expect([...diffSets(set([], { folderId: "f1" }), set([])).meta]).toEqual(["folderId"]);
  });

  it("дата и Timestamp с тем же временем равны", () => {
    const ms = Date.parse("2026-12-01T10:00:00Z");
    expect(canon({ at: new Date(ms) })).toBe(canon({ at: { toMillis: () => ms, seconds: 1 } }));
  });

  it("изменения копятся до записи", () => {
    const m = mergeChanges(diffSets(set([card("a")]), set([card("a"), card("b")])), diffSets(set([card("a"), card("b")]), set([card("b")])));
    expect([...m.cards]).toEqual(["b"]);
    expect([...m.deleted]).toEqual(["a"]);
    expect(m.whole).toBe(false);
  });
});
