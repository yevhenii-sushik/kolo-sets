import { describe, expect, it } from "vitest";
import { ALL_ACHIEVEMENTS, RETIRED_ACHIEVEMENTS } from "../utils/achievements";
import { byShelf, closest, shelfGroup } from "./medalShelf";

describe("полка медалей", () => {
  it("каждая медаль попадает в группу по смыслу", () => {
    expect(shelfGroup("first_study")).toBe("start");
    expect(shelfGroup("collections_5")).toBe("start");
    expect(shelfGroup("orbits_52")).toBe("orbits");
    expect(shelfGroup("streak_30")).toBe("orbits");
    expect(shelfGroup("cards_1000")).toBe("words");
    expect(shelfGroup("flashcards_10")).toBe("training");
    expect(shelfGroup("perfect_quiz")).toBe("quiz");
    expect(shelfGroup("night_owl")).toBe("special");
    expect(shelfGroup("something_new")).toBe("special");
  });

  it("раскладка сохраняет все медали и не даёт пустых групп", () => {
    const all = [...ALL_ACHIEVEMENTS, ...RETIRED_ACHIEVEMENTS];
    const groups = byShelf(all);
    expect(groups.flatMap((g) => g.items)).toHaveLength(all.length);
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
    expect(byShelf([{ id: "night_owl" }]).map((g) => g.group)).toEqual(["special"]);
    expect(byShelf([{ id: "first_study" }, { id: "beta", group: "keepsakes" as const }]).map((g) => g.group)).toEqual([
      "keepsakes",
      "start",
    ]);
  });

  it("«почти получено»: ближайшие начатые, без разовых, полученных и нулевых", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }];
    const p: Record<string, [number, number]> = { a: [9, 10], b: [1, 1], c: [0, 50], d: [25, 50], e: [5, 10] };
    const res = closest(items, ["e"], (i) => {
      const [current, target] = p[i.id];
      return { current, target, percentage: Math.min(100, (current / target) * 100) };
    });
    expect(res.map((r) => r.item.id)).toEqual(["a", "d"]);
  });
});
