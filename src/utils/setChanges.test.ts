import { describe, expect, it } from "vitest";
import type { Card, Collection } from "../types";
import { canon, diffSets, hasChanges, mergeChanges, placeCards } from "./setChanges";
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

// Перестановка слов в наборе (docs/specs/15-words-tab.md, 2.2)
describe("перестановка карточек", () => {
  it("смена порядка — изменение без записи самих карточек", () => {
    const [a, b, c] = [card("a"), card("b"), card("c")];
    const d = diffSets(set([a, b, c]), set([c, a, b]));
    expect(d.order).toBe(true);
    expect(d.cards.size).toBe(0);
    expect(hasChanges(d)).toBe(true);
  });

  it("новая в конце и удалённая — не перестановка", () => {
    expect(diffSets(set([card("a"), card("b")]), set([card("b"), card("c")])).order).toBe(false);
  });

  it("перестановка копится до записи", () => {
    const [a, b] = [card("a"), card("b")];
    expect(mergeChanges(diffSets(set([a, b]), set([b, a])), diffSets(set([b, a]), set([b, a]))).order).toBe(true);
  });

  const at = (entries: [string, number][]) => new Map(entries);

  it("одна перестановка — одно новое место между соседями", () => {
    const moved = placeCards(["b", "a", "c", "d"], at([["a", 0], ["b", 1], ["c", 2], ["d", 3]]), 4);
    expect(moved.size).toBe(1);
    const [[id, pos]] = [...moved];
    // Сдвинута одна из двух — та, что вне самой длинной цепочки; новое место между соседями
    expect(id === "a" ? pos > 1 && pos < 2 : pos < 0).toBe(true);
  });

  it("в начало и в конец", () => {
    expect([...placeCards(["d", "a", "b", "c"], at([["a", 0], ["b", 1], ["c", 2], ["d", 3]]), 4)]).toEqual([["d", -1]]);
    expect([...placeCards(["b", "c", "d", "a"], at([["a", 0], ["b", 1], ["c", 2], ["d", 3]]), 4)]).toEqual([["a", 4]]);
  });

  it("несколько подряд — поровну между соседями; новые — в конец", () => {
    const moved = placeCards(["a", "x", "y", "b", "c", "e", "n"], at([["a", 0], ["b", 3], ["c", 4], ["e", 5], ["x", 8], ["y", 9]]), 10);
    expect([...moved]).toEqual([["x", 1], ["y", 2], ["n", 10]]);
  });

  it("порядок не меняли — писать нечего", () => {
    expect(placeCards(["a", "b"], at([["a", 0], ["b", 4]]), 5).size).toBe(0);
  });

  it("места между соседями не осталось — набор нумеруется заново", () => {
    const lo = 1;
    const hi = lo + Number.EPSILON;
    const moved = placeCards(["a", "c", "b"], at([["a", lo], ["b", hi], ["c", 9]]), 10);
    expect([...moved]).toEqual([["a", 0], ["c", 1], ["b", 2]]);
  });
});
