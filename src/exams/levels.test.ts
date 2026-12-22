import { describe, expect, it } from "vitest";
import {
  courseLevelOf,
  examProfilePatch,
  examRange,
  examTotal,
  isLevelOpen,
  levelState,
  passCount,
  pickedLockedLevel,
  retryAtOf,
  retryDay,
  toDate,
  unlocksLevel,
} from "./levels";

describe("levelState: что открыто и какой экзамен открывает закрытое (С7.1, С7.4)", () => {
  it("курс без экзаменов — всё открыто", () => {
    expect(levelState("en", "B2", null)).toEqual({ kind: "free" });
    expect(levelState("ru", "A2", null)).toEqual({ kind: "free" });
    expect(levelState(undefined, "A2", null)).toEqual({ kind: "free" });
  });

  it("новичок: A1 открыт, его экзамен откроет A2; A2 закрыт экзаменом A1", () => {
    expect(levelState("nb", "A1", null)).toEqual({ kind: "open", exam: { level: "a1", levels: ["a1"] } });
    expect(levelState("nb", "A2", null)).toEqual({ kind: "locked", exam: { level: "a1", levels: ["a1"] } });
  });

  it("сразу на B1/B2 — сборный экзамен по всем уровням ниже", () => {
    expect(levelState("nb", "B1", null)).toEqual({ kind: "locked", exam: { level: "a2", levels: ["a1", "a2"] } });
    expect(levelState("nb", "B2", null)).toEqual({ kind: "locked", exam: { level: "b1", levels: ["a1", "a2", "b1"] } });
  });

  it("подтверждён A1: A2 открыт, B1 — обычный экзамен A2, B2 — сборный A2–B1", () => {
    expect(levelState("nb", "A1", "a1")).toEqual({ kind: "confirmed" });
    expect(levelState("nb", "A2", "a1")).toEqual({ kind: "open", exam: { level: "a2", levels: ["a2"] } });
    expect(levelState("nb", "B1", "a1")).toEqual({ kind: "locked", exam: { level: "a2", levels: ["a2"] } });
    expect(levelState("nb", "B2", "a1")).toEqual({ kind: "locked", exam: { level: "b1", levels: ["a2", "b1"] } });
  });

  it("подтверждён B1: B2 открыт и подтверждается своим экзаменом; подтверждён B2 — всё подтверждено", () => {
    expect(levelState("nb", "B2", "b1")).toEqual({ kind: "open", exam: { level: "b2", levels: ["b2"] } });
    expect(levelState("nb", "B2", "b2")).toEqual({ kind: "confirmed" });
    expect(unlocksLevel("b2")).toBeNull();
    expect(unlocksLevel("a1")).toBe("a2");
  });

  it("isLevelOpen: закрыт только уровень выше подтверждённого + 1", () => {
    expect(["A1", "A2", "B1", "B2"].map((l) => isLevelOpen("nb", l as "A1", "a1"))).toEqual([true, true, false, false]);
    expect(isLevelOpen("en", "B2", null)).toBe(true);
  });
});

describe("подписи экзамена", () => {
  it("40 вопросов у обычного, 60 у сборного; порог — как у сервера", () => {
    expect(examTotal(["a1"])).toBe(40);
    expect(examTotal(["a1", "a2"])).toBe(60);
    expect(passCount(40)).toBe(32);
    expect(passCount(60)).toBe(48);
  });

  it("examRange: A1 или A1–B1", () => {
    expect(examRange(["a1"])).toBe("A1");
    expect(examRange(["a1", "a2", "b1"])).toBe("A1–B1");
  });

  it("retryDay: сегодня, завтра, позже — по календарным дням", () => {
    const now = new Date(2026, 11, 22, 10, 0);
    expect(retryDay(new Date(2026, 11, 22, 23, 0), now)).toBe("today");
    expect(retryDay(new Date(2026, 11, 23, 9, 0), now)).toBe("tomorrow");
    expect(retryDay(new Date(2026, 11, 25, 9, 0), now)).toBe("later");
  });
});

describe("профиль: уровень и пересдача", () => {
  const now = new Date("2026-12-22T12:00:00Z");

  it("toDate понимает Timestamp, копию из localStorage и строку сервера", () => {
    const at = new Date("2026-12-23T12:00:00Z");
    expect(toDate({ toDate: () => at })).toEqual(at);
    expect(toDate({ seconds: at.getTime() / 1000, nanoseconds: 0 })).toEqual(at);
    expect(toDate(at.toISOString())).toEqual(at);
    expect(toDate("не дата")).toBeNull();
    expect(toDate(null)).toBeNull();
  });

  it("courseLevelOf — только по courseLevels курса, чужую форму не признаёт", () => {
    expect(courseLevelOf({ courseLevels: { nb: { level: "a2", at: null } } }, "nb")).toBe("a2");
    expect(courseLevelOf({ courseLevels: { nb: { level: "c1" } } }, "nb")).toBeNull();
    expect(courseLevelOf({ courseLevels: { nb: "a2" } }, "nb")).toBeNull();
    expect(courseLevelOf(null, "nb")).toBeNull();
  });

  it("retryAtOf: прошедший срок — уже можно", () => {
    expect(retryAtOf({ examRetryAt: { nb: "2026-12-23T08:00:00Z" } }, "nb", now)).toEqual(new Date("2026-12-23T08:00:00Z"));
    expect(retryAtOf({ examRetryAt: { nb: "2026-12-22T08:00:00Z" } }, "nb", now)).toBeNull();
    expect(retryAtOf({ examRetryAt: { en: "2026-12-23T08:00:00Z" } }, "nb", now)).toBeNull();
    expect(retryAtOf({}, "nb", now)).toBeNull();
  });

  it("examProfilePatch: сдал — уровень и снятый срок; провал — срок; другие курсы не трогает", () => {
    const profile = { courseLevels: { xx: { level: "a1" } }, examRetryAt: { nb: "old", xx: "keep" } };
    expect(examProfilePatch(profile, "nb", { courseLevel: { level: "a2", at: "2026-12-22T12:00:00Z" }, retryAt: null })).toEqual({
      courseLevels: { xx: { level: "a1" }, nb: { level: "a2", at: "2026-12-22T12:00:00Z" } },
      examRetryAt: { xx: "keep" },
    });
    expect(examProfilePatch(profile, "nb", { retryAt: "2026-12-23T12:00:00Z" })).toEqual({
      examRetryAt: { nb: "2026-12-23T12:00:00Z", xx: "keep" },
    });
    expect(examProfilePatch(null, "nb", {})).toEqual({});
  });

  it("pickedLockedLevel: выбор первого входа подсказывает экзамен, пока уровень закрыт", () => {
    expect(pickedLockedLevel("nb", "b1", null)).toBe("B1");
    expect(pickedLockedLevel("nb", "b1", "a2")).toBeNull(); // B1 уже открыт
    expect(pickedLockedLevel("nb", undefined, null)).toBeNull();
    expect(pickedLockedLevel("nb", "c1", null)).toBeNull();
    expect(pickedLockedLevel("en", "b1", null)).toBeNull();
  });
});
