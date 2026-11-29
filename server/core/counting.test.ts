import { describe, expect, it } from "vitest";
import { AchievementType } from "../../src/types";
import { answersToCount, isCounted, leaveState } from "./counting";
import { applySession, parseSession, verdictOf, type SessionInput } from "./session";
import { PERFECT_QUIZ_MIN, sessionXp } from "./xp";

const info = { cardsInSession: 40, totalCards: 40, collectionsCount: 2 };
const NOON = new Date("2026-11-06T13:00:00Z");
const session = (over: Partial<SessionInput> = {}): SessionInput => ({
  id: "session-0001",
  kind: "flashcards",
  collectionIds: ["a"],
  cards: 20,
  durationSec: 120,
  timezone: "Europe/Oslo",
  ...over,
});

describe("сколько нужно до зачёта", () => {
  it("от 10 ответов; короче — всё, что есть", () => {
    expect(answersToCount("flashcards", 20)).toBe(10);
    expect(answersToCount("quiz", 7)).toBe(7);
    expect(answersToCount("perigee", 20)).toBe(10);
    expect(answersToCount("speed", 60)).toBe(10);
  });
  it("набор меньше пяти слов не засчитывается, короткая сессия Perigee — да: её длину выбирает Kolo", () => {
    expect(answersToCount("flashcards", 4)).toBeNull();
    expect(answersToCount("quiz", 4)).toBeNull();
    expect(answersToCount("flashcards", 5)).toBe(5);
    expect(answersToCount("perigee", 1)).toBe(1);
  });
});

describe("засчитана ли тренировка", () => {
  it("ушёл с середины: 10 ответов — да, 9 — нет, в любом режиме", () => {
    for (const kind of ["flashcards", "quiz", "perigee", "speed"] as const) {
      expect(isCounted({ kind, cards: 10, partial: true })).toBe(true);
      expect(isCounted({ kind, cards: 9, partial: true })).toBe(false);
    }
  });
  it("пройдено до конца: карточки и тест — от пяти слов, Perigee — сколько было, Блиц — от десяти", () => {
    expect(isCounted({ kind: "flashcards", cards: 1 })).toBe(false);
    expect(isCounted({ kind: "quiz", cards: 4 })).toBe(false);
    expect(isCounted({ kind: "flashcards", cards: 5 })).toBe(true);
    expect(isCounted({ kind: "perigee", cards: 1 })).toBe(true);
    expect(isCounted({ kind: "speed", cards: 9 })).toBe(false);
  });
  it("закрепление само по себе тренировка только от десяти ответов", () => {
    expect(isCounted({ kind: "flashcards", cards: 6, practice: true })).toBe(false);
    expect(isCounted({ kind: "flashcards", cards: 10, practice: true })).toBe(true);
  });
});

describe("выход с середины", () => {
  it("сколько осталось до зачёта", () => {
    expect(leaveState("perigee", 7, 13)).toEqual({ counted: false, partial: true, more: 3 });
    expect(leaveState("perigee", 14, 6)).toEqual({ counted: true, partial: true, more: 0 });
    expect(leaveState("quiz", 5, 2)).toEqual({ counted: false, partial: true, more: 2 });
    expect(leaveState("speed", 9, 1)).toEqual({ counted: false, partial: true, more: 1 });
  });
  it("все слова отвечены, остались повторы ошибок — тренировка закончена", () => {
    expect(leaveState("flashcards", 7, 0)).toEqual({ counted: true, partial: false, more: 0 });
    expect(leaveState("perigee", 3, 0)).toEqual({ counted: true, partial: false, more: 0 });
  });
  it("слов мало — зачёта не будет", () => {
    expect(leaveState("flashcards", 2, 1)).toEqual({ counted: false, partial: true, more: null });
    expect(leaveState("quiz", 4, 0)).toEqual({ counted: false, partial: false, more: null });
  });
  it("окно выхода и сервер решают одинаково", () => {
    for (const kind of ["flashcards", "quiz", "perigee", "speed"] as const)
      for (let answered = 1; answered <= 25; answered++)
        for (let left = kind === "speed" ? 1 : 0; left <= 25; left++) {
          const { counted, partial } = leaveState(kind, answered, left);
          expect([kind, answered, left, counted]).toEqual([kind, answered, left, isCounted({ kind, cards: answered, partial })]);
        }
  });
});

describe("решение сервера", () => {
  const studied = applySession({}, session(), info, NOON).patch;

  it("мало ответов: в пустой день не принимаем, в день с тренировкой — опыт без зачёта", () => {
    const one = session({ id: "session-0002", cards: 1, durationSec: 10 });
    expect(verdictOf({}, one, NOON)).toBe("too-few");
    expect(verdictOf(studied, one, NOON)).toBe("extra");
    expect(verdictOf(studied, one, new Date("2026-11-07T13:00:00Z"))).toBe("too-few");
    expect(verdictOf({}, session({ cards: 12, partial: true }), NOON)).toBe("counted");
  });

  it("extra: опыт и слова дня растут, счётчики, дни и починка — нет", () => {
    const { patch, result } = applySession(studied, session({ id: "session-0002", cards: 3, durationSec: 20 }), info, NOON);
    expect(patch.xp).toBeGreaterThan(studied.xp!);
    expect(patch.stats.flashcardSessions).toBe(studied.stats.flashcardSessions);
    expect(patch.studyHistory).toEqual([{ date: "2026-11-06", sessions: 1, cardsStudied: 23, timeSpent: 140 }]);
    expect(patch.orbit).toEqual(studied.orbit);
    expect(result.streak).toEqual({ current: 1, longest: 1, extendedToday: false });
  });

  it("закрепление из пары слов не двигает починку серии, полная тренировка — двигает", () => {
    const repair = { failedWeek: "2026-10-26", until: "2026-11-08", sessions: 1, streakBefore: 3 };
    const state = { ...studied, orbit: { ...studied.orbit!, week: "2026-11-02", repair } };
    expect(applySession(state, session({ id: "session-0002", cards: 2, durationSec: 9, practice: true }), info, NOON).patch.orbit?.repair?.sessions).toBe(1);
    expect(applySession(state, session({ id: "session-0003" }), info, NOON).patch.orbit?.repair?.sessions).toBe(2);
  });

  it("брошенная с десятью ответами: день, серия и счётчик", () => {
    const { patch, result } = applySession({}, session({ kind: "perigee", cards: 14, correct: 12, partial: true }), info, NOON);
    expect(result.streak.current).toBe(1);
    expect(patch.stats.flashcardSessions).toBe(1);
    expect(patch.orbit?.days).toEqual(["2026-11-06"]);
  });

  it("безупречность — только за пройденное до конца", () => {
    const perfect = { cards: PERFECT_QUIZ_MIN, correct: PERFECT_QUIZ_MIN, durationSec: 30 };
    const left = applySession({}, session({ kind: "quiz", ...perfect, partial: true }), info, NOON);
    expect(left.patch.stats.quizzesTaken).toBe(1);
    expect(left.patch.stats.perfectQuizzes).toBe(0);
    expect(left.result.newAchievements).not.toContain(AchievementType.PERFECT_QUIZ);
    expect(left.result.newAchievements).not.toContain(AchievementType.SPEED_DEMON);
    expect(sessionXp("quiz", 10, 10, true)).toBe(20);
    expect(sessionXp("quiz", 10, 10)).toBe(30);

    const know = session({ kind: "perigee", cards: 12, correct: 12, allKnow: true });
    expect(applySession({}, { ...know, partial: true }, info, NOON).result.newAchievements).not.toContain(AchievementType.ALL_KNOW);
    expect(applySession({}, know, info, NOON).result.newAchievements).toContain(AchievementType.ALL_KNOW);

    const blitz = session({ kind: "speed", cards: 32, correct: 32, durationSec: 40 });
    expect(applySession({}, { ...blitz, partial: true }, info, NOON).result.newAchievements).not.toContain(AchievementType.SPEED_DEMON);
  });

  it("partial разбирается строго; старые копии приложения его не шлют", () => {
    expect(parseSession({ ...session(), partial: "yes" })).toEqual({ ok: false, reason: "partial" });
    const parsed = parseSession(session());
    expect(parsed.ok && parsed.session.partial).toBe(undefined);
  });
});
