import { describe, expect, it } from "vitest";
import { AchievementType } from "../../types";
import type { Progression } from "../../api/progress";
import { momentsOf } from "./ProgressMoments";
import { momentsHeld } from "../../utils/momentsHold";

// Шаг 14 (docs/specs/06-audit-fixes.md): одна очередь праздников — медали в ней вместе с орбитой и уровнем
function progression(over: { events?: Progression["events"]; levelUp?: boolean; gained?: number } = {}): Progression {
  return {
    xp: { total: 300, gained: 20, level: 3, levelUp: over.levelUp ?? false, into: 10, next: 200 },
    orbit: {
      week: "2026-W51",
      days: [],
      goal: 3,
      goalSet: true,
      closed: true,
      streak: 2,
      longest: 2,
      shields: 0,
      status: "done" as Progression["orbit"]["status"],
      repairReady: false,
    },
    capsules: { count: 1, gained: over.gained ?? 0 },
    events: over.events ?? [],
    weeks: [],
  };
}

describe("momentsOf", () => {
  it("медали тренировки — одно окно после орбиты и уровня, перед капсулой", () => {
    const p = progression({ events: ["orbitClosed"], levelUp: true, gained: 1 });
    const kinds = momentsOf(p, [AchievementType.FIRST_STUDY, AchievementType.FIRST_COLLECTION]).map((m) => m.kind);
    expect(kinds).toEqual(["orbit", "level", "medals", "capsule"]);
  });

  it("несколько медалей не дробятся на отдельные окна", () => {
    const moments = momentsOf(null, [AchievementType.FIRST_STUDY, AchievementType.FIRST_COLLECTION]);
    expect(moments).toEqual([{ kind: "medals", ids: [AchievementType.FIRST_STUDY, AchievementType.FIRST_COLLECTION] }]);
  });

  it("без прогресса и без медалей праздновать нечего", () => {
    expect(momentsOf(null, [])).toEqual([]);
    expect(momentsOf(progression())).toEqual([]);
  });

  it("неизвестная медаль (старый клиент, новый сервер) не попадает в окно", () => {
    expect(momentsOf(null, ["not_a_medal" as AchievementType])).toEqual([]);
  });
});

describe("momentsHeld", () => {
  it("посреди тренировки праздники ждут итога", () => {
    expect(momentsHeld(true, 0, 0)).toBe(true);
    expect(momentsHeld(true, 1, 1)).toBe(false); // итог — тоже окно, но его праздник не ждёт
  });

  it("ждут, пока открыто другое окно", () => {
    expect(momentsHeld(false, 0, 1)).toBe(true);
    expect(momentsHeld(true, 1, 2)).toBe(true); // поверх итога открыли ещё окно
    expect(momentsHeld(false, 0, 0)).toBe(false);
  });
});
