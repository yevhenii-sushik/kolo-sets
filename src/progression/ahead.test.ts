import { describe, expect, it } from "vitest";
import { rewardsAhead } from "./ahead";

describe("rewardsAhead", () => {
  it("нет данных сервера — нечего показать", () => {
    expect(rewardsAhead({})).toEqual([]);
  });

  it("уровень: сколько опыта до следующего", () => {
    expect(rewardsAhead({ xp: { level: 4, into: 120, next: 300 } })).toEqual([
      { kind: "level", left: 180, level: 5, done: 120, target: 300 },
    ]);
  });

  it("полученная медаль не показывается", () => {
    expect(rewardsAhead({ medal: { id: "cards_50", current: 50, target: 50 } })).toEqual([]);
  });

  it("ближе к цели — выше", () => {
    const rows = rewardsAhead({
      xp: { level: 2, into: 10, next: 100 }, // 10 %
      medal: { id: "cards_50", current: 30, target: 50 }, // 60 %
    });
    expect(rows.map((r) => r.kind)).toEqual(["medal", "level"]);
  });
});
