import { describe, expect, it } from "vitest";
import { byMonth, orbitCalendar } from "./orbitCalendar";

const current = { week: "2026-12-07", goal: 4, days: ["2026-12-07"], closed: false };

describe("календарь орбит", () => {
  it("новичок: только текущая неделя", () => {
    expect(orbitCalendar({ current, results: [], history: [] })).toEqual([
      { week: "2026-12-07", kind: "current", goal: 4, done: 1, days: ["2026-12-07"], closed: false },
    ]);
  });

  it("недели с итогами — точно, до них — только дни, пустые недели — тоже в ряду", () => {
    const weeks = orbitCalendar({
      current,
      results: [{ week: "2026-11-30", goal: 3, days: 2, closed: false, shield: true }],
      history: [
        { date: "2026-11-17", sessions: 1 },
        { date: "2026-11-18", sessions: 2 },
        { date: "2026-11-19", sessions: 0 }, // день без засчитанной тренировки не считается
        { date: "2026-12-01", sessions: 1 },
        { date: "2026-12-02", sessions: 1 },
      ],
    });
    expect(weeks.map((w) => [w.week, w.kind, w.done, w.closed])).toEqual([
      ["2026-11-16", "early", 2, false],
      ["2026-11-23", "early", 0, false],
      ["2026-11-30", "exact", 2, false],
      ["2026-12-07", "current", 1, false],
    ]);
    expect(weeks[2]).toMatchObject({ goal: 3, shield: true, repaired: false, days: ["2026-12-01", "2026-12-02"] });
    expect(weeks[0].goal).toBe(7);
  });

  it("не больше года", () => {
    const weeks = orbitCalendar({ current, results: [], history: [{ date: "2024-01-03", sessions: 1 }] });
    expect(weeks).toHaveLength(53);
    expect(weeks[weeks.length - 1].kind).toBe("current");
  });

  it("по месяцам, новые сверху", () => {
    const weeks = orbitCalendar({ current, results: [], history: [{ date: "2026-11-24", sessions: 1 }] });
    expect(byMonth(weeks).map((m) => [m.month, m.weeks.length])).toEqual([
      ["2026-12", 1],
      ["2026-11", 2], // 23 и 30 ноября — месяц по понедельнику недели
    ]);
  });
});
