import { describe, expect, it } from "vitest";
import { AchievementType } from "../../src/types";
import { applyCollectionUnlocks, applySession, checkPlausibility, collectionAchievements, parseSession, type SessionInput } from "./session";
import { addDays, dayKey, hourIn, safeTimeZone } from "./time";

const info = { cardsInSession: 10, totalCards: 20, collectionsCount: 2 };
const session = (over: Partial<SessionInput> = {}): SessionInput => ({
  id: "session-0001",
  kind: "flashcards",
  collectionIds: ["a"],
  cards: 8,
  durationSec: 120,
  timezone: "Europe/Oslo",
  ...over,
});
// 14:00 по Осло 6 ноября (UTC+1)
const NOON = new Date("2026-11-06T13:00:00Z");

describe("время", () => {
  it("ключ дня и час — в часовом поясе пользователя", () => {
    const lateUtc = new Date("2026-11-06T23:30:00Z");
    expect(dayKey(lateUtc, "UTC")).toBe("2026-11-06");
    expect(dayKey(lateUtc, "Europe/Oslo")).toBe("2026-11-07");
    expect(hourIn(lateUtc, "Europe/Oslo")).toBe(0);
    expect(dayKey(lateUtc, "America/New_York")).toBe("2026-11-06");
  });
  it("сдвиг дней через границу месяца и года", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("неизвестный часовой пояс — UTC", () => {
    expect(safeTimeZone("Mars/Base")).toBe("UTC");
    expect(safeTimeZone(undefined)).toBe("UTC");
    expect(safeTimeZone("Europe/Kyiv")).toBe("Europe/Kyiv");
  });
});

describe("история дней", () => {
  it("первая тренировка: запись в истории, «Начало пути»", () => {
    const { patch, result } = applySession({}, session(), info, NOON);
    expect(patch.studyHistory).toEqual([{ date: "2026-11-06", sessions: 1, cardsStudied: 8, timeSpent: 120 }]);
    expect(patch.stats.flashcardSessions).toBe(1);
    expect(result.newAchievements).toContain(AchievementType.FIRST_STUDY);
  });

  it("вторая тренировка в тот же день копит историю", () => {
    const first = applySession({}, session(), info, NOON).patch;
    const { patch, result } = applySession(first, session({ id: "session-0002" }), info, new Date("2026-11-06T18:00:00Z"));
    expect(patch.studyHistory).toEqual([{ date: "2026-11-06", sessions: 2, cardsStudied: 16, timeSpent: 240 }]);
    expect(result.newAchievements).not.toContain(AchievementType.FIRST_STUDY);
  });

  it("дневная серия больше не считается: прежние поля профиля тренировка не трогает", () => {
    const state = { currentStreak: 4, longestStreak: 9, lastStudyDay: "2026-11-05" };
    const { patch, result } = applySession(state, session(), info, NOON);
    expect(patch).not.toHaveProperty("currentStreak");
    expect(patch).not.toHaveProperty("longestStreak");
    expect(result).not.toHaveProperty("streak");
  });

  it("полночь в Осло — уже новый день, хотя по UTC ещё вчера", () => {
    const { patch, result } = applySession({ lastStudyDay: "2026-11-06" }, session(), info, new Date("2026-11-06T23:30:00Z"));
    expect(result.day).toBe("2026-11-07");
    expect(patch.studyHistory).toEqual([{ date: "2026-11-07", sessions: 1, cardsStudied: 8, timeSpent: 120 }]);
  });

  it("старый профиль без lastStudyDay: перерыв считается от lastStudyDate в часовом поясе", () => {
    // 23:30 UTC 29 октября = 00:30 30 октября в Осло: до 6 ноября прошло ровно 7 дней — ещё не «возвращение»
    const comeback = (at: string) => applySession({ lastStudyDate: new Date(at) }, session(), info, NOON).result.newAchievements;
    expect(comeback("2026-10-29T23:30:00Z")).not.toContain(AchievementType.COMEBACK);
    expect(comeback("2026-10-28T12:00:00Z")).toContain(AchievementType.COMEBACK);
  });
});

// Серия в Kolo одна — орбиты (docs/specs/06-audit-fixes.md, шаг 13)
describe("медали за орбиты подряд", () => {
  const { ORBITS_2, ORBITS_4, ORBITS_8, STREAK_3 } = AchievementType;
  // Пятница 6 ноября; на неделе уже два дня, третий — эта тренировка
  const orbit = { goal: 3, goalSet: true, week: "2026-11-02", days: ["2026-11-02", "2026-11-04"], closed: false, streak: 0, longest: 0, shields: 0 };
  const unlocked = (o: Partial<typeof orbit>, s = session(), achievements: AchievementType[] = []) =>
    applySession({ orbit: { ...orbit, ...o }, achievements }, s, info, NOON).result.newAchievements;

  it("тренировка замкнула вторую орбиту подряд — медаль сразу же", () => {
    expect(unlocked({ streak: 1, longest: 1 })).toContain(ORBITS_2);
    expect(unlocked({ streak: 1, longest: 1 })).not.toContain(ORBITS_4);
    expect(unlocked({ streak: 0, longest: 0 })).not.toContain(ORBITS_2);
  });

  it("рекорд, набранный до появления медалей, приходит с ближайшей тренировкой — и один раз", () => {
    const old = { streak: 1, longest: 9, days: [] };
    expect(unlocked(old)).toEqual(expect.arrayContaining([ORBITS_2, ORBITS_4, ORBITS_8]));
    expect(unlocked(old, session(), [ORBITS_2, ORBITS_4])).not.toContain(ORBITS_2);
  });

  it("создание набора медалей за орбиты не даёт: они — за практику", () => {
    expect(applyCollectionUnlocks({ orbit: { ...orbit, longest: 9 } }, info, "2026-11-06")?.result.newAchievements ?? []).not.toContain(ORBITS_2);
  });

  it("медали за дни подряд больше не выдаются", () => {
    const state = { currentStreak: 200, longestStreak: 200, lastStudyDay: "2026-11-05" };
    expect(applySession(state, session(), info, NOON).result.newAchievements).not.toContain(STREAK_3);
  });

  it("за медаль — опыт, но не капсула: капсула за 4 орбиты подряд уже есть", () => {
    const closing = { streak: 3, longest: 3 };
    const { result } = applySession({ orbit: { ...orbit, ...closing }, capsules: 0, achievements: [ORBITS_2] }, session(), info, NOON);
    expect(result.newAchievements).toContain(ORBITS_4);
    const { level, total } = result.progression.xp;
    // Орбита + веха четырёх орбит + новые уровни
    expect(result.progression.capsules.gained).toBe(2 + (level - 1));
    expect(total).toBeGreaterThan(50);
  });
});

describe("счётчики и достижения", () => {
  it("тест без ошибок считается идеальным", () => {
    const { patch, result } = applySession({}, session({ kind: "quiz", cards: 10, correct: 10, durationSec: 200 }), info, NOON);
    expect(patch.stats.quizzesTaken).toBe(1);
    expect(patch.stats.perfectQuizzes).toBe(1);
    expect(result.newAchievements).toEqual(expect.arrayContaining([AchievementType.QUIZ_1, AchievementType.PERFECT_QUIZ]));
  });

  it("короткий тест без ошибок — не идеальный: «Идеально» и бонус от 10 вопросов", () => {
    const { patch, result } = applySession({}, session({ kind: "quiz", cards: 5, correct: 5, durationSec: 40 }), info, NOON);
    expect(patch.stats.quizzesTaken).toBe(1);
    expect(patch.stats.perfectQuizzes).toBe(0);
    expect(result.newAchievements).not.toContain(AchievementType.PERFECT_QUIZ);
  });

  it("работа над ошибками после теста — практика: опыт есть, тестом и тренировкой не считается", () => {
    const test = applySession({}, session({ kind: "quiz", cards: 10, correct: 7, durationSec: 200 }), info, NOON).patch;
    const { patch, result } = applySession(test, session({ id: "session-0002", kind: "quiz", cards: 3, correct: 3, durationSec: 40, practice: true }), info, NOON);
    expect(patch.stats.quizzesTaken).toBe(1);
    expect(patch.stats.perfectQuizzes).toBe(0);
    expect(patch.studyHistory.at(-1)).toMatchObject({ sessions: 1, cardsStudied: 13 });
    expect(patch.xp).toBeGreaterThan(test.xp);
    expect(result.newAchievements).not.toContain(AchievementType.SPEED_DEMON);
  });

  it("«Скоростной демон» — быстро и при этом верно, а не нажатия наугад", () => {
    const guess = applySession({}, session({ kind: "quiz", cards: 10, correct: 5, durationSec: 30 }), info, NOON).result;
    expect(guess.newAchievements).not.toContain(AchievementType.SPEED_DEMON);
    const fast = applySession({}, session({ kind: "quiz", cards: 10, correct: 8, durationSec: 30 }), info, NOON).result;
    expect(fast.newAchievements).toContain(AchievementType.SPEED_DEMON);
  });

  it("«Скоростной демон» за Блиц — 30 ответов за раунд и от 80% верно", () => {
    const few = applySession({}, session({ kind: "speed", cards: 25, correct: 25, durationSec: 60 }), info, NOON).result;
    expect(few.newAchievements).not.toContain(AchievementType.SPEED_DEMON);
    const sloppy = applySession({}, session({ kind: "speed", cards: 40, correct: 30, durationSec: 60 }), info, NOON).result;
    expect(sloppy.newAchievements).not.toContain(AchievementType.SPEED_DEMON);
    const fast = applySession({}, session({ kind: "speed", cards: 32, correct: 28, durationSec: 60 }), info, NOON).result;
    expect(fast.newAchievements).toContain(AchievementType.SPEED_DEMON);
  });

  it("игра не трогает счётчики флэшкарт и тестов", () => {
    const { patch, result } = applySession({}, session({ kind: "speed", cards: 40, durationSec: 60 }), info, NOON);
    expect(patch.stats.gamesPlayed).toBe(1);
    expect(patch.stats.flashcardSessions).toBe(0);
    expect(patch.stats.quizzesTaken).toBe(0);
    // Раунд Блица — тоже тренировка: медаль за первую есть, медалей за флэшкарты нет (docs/specs/06-audit-fixes.md, шаг 1)
    expect(result.newAchievements).toContain(AchievementType.FIRST_STUDY);
    expect(result.newAchievements).not.toContain(AchievementType.FLASHCARDS_1);
  });

  it("возвращение после 8 дней, марафон, сова", () => {
    const state = { lastStudyDay: "2026-10-29" };
    const night = new Date("2026-11-06T00:30:00Z"); // 01:30 в Осло
    const { result } = applySession(state, session({ durationSec: 1900 }), info, night);
    expect(result.newAchievements).toEqual(
      expect.arrayContaining([AchievementType.COMEBACK, AchievementType.MARATHON, AchievementType.NIGHT_OWL]),
    );
  });

  it("«Знаю всё!» — за сессию Perigee без ошибок, а не за самооценку флэшкарт", () => {
    const flash = applySession({}, session({ allKnow: true }), info, NOON).result;
    expect(flash.newAchievements).not.toContain(AchievementType.ALL_KNOW);
    const perigee = applySession({}, session({ kind: "perigee", cards: 8, correct: 8, allKnow: true }), info, NOON).result;
    expect(perigee.newAchievements).toContain(AchievementType.ALL_KNOW);
  });

  it("закрепление трудных даёт опыт и слова дня, но не считается отдельной тренировкой", () => {
    const round = applySession({}, session(), info, NOON).patch;
    const { patch } = applySession(round, session({ id: "session-0002", cards: 3, durationSec: 30, practice: true }), info, NOON);
    expect(patch.stats.flashcardSessions).toBe(1);
    expect(patch.studyHistory.at(-1)).toMatchObject({ sessions: 1, cardsStudied: 11 });
    expect(patch.xp).toBeGreaterThan(round.xp);
    expect(parseSession({ ...session(), practice: "yes" })).toEqual({ ok: false, reason: "practice" });
  });

  it("уже открытые достижения не выдаются повторно", () => {
    const state = { achievements: [AchievementType.FIRST_STUDY] };
    const { patch, result } = applySession(state, session(), info, NOON);
    expect(result.newAchievements).not.toContain(AchievementType.FIRST_STUDY);
    expect(patch.achievements.filter((a) => a === AchievementType.FIRST_STUDY)).toHaveLength(1);
  });

  it("достижения за наборы не открывают «Сову» и прочие достижения тренировки", () => {
    const ids = collectionAchievements({}, { cardsInSession: 0, totalCards: 10, collectionsCount: 3 });
    expect(ids).toEqual(expect.arrayContaining([AchievementType.FIRST_COLLECTION, AchievementType.CARDS_10, AchievementType.COLLECTIONS_3]));
    expect(ids).not.toContain(AchievementType.NIGHT_OWL);
    expect(ids).not.toContain(AchievementType.EARLY_BIRD);
  });
});

describe("правдоподобие", () => {
  it("обычная тренировка проходит", () => {
    expect(checkPlausibility(session(), info)).toBeNull();
  });
  it("слишком быстро, больше карточек, чем в наборах, слишком долго", () => {
    expect(checkPlausibility(session({ cards: 8, durationSec: 3 }), info)).toBe("too-fast");
    expect(checkPlausibility(session({ cards: 30, durationSec: 300 }), info)).toBe("more-cards-than-sets");
    expect(checkPlausibility(session({ durationSec: 5 * 3600 }), info)).toBe("too-long");
    expect(checkPlausibility(session({ kind: "quiz", cards: 8, correct: 9 }), info)).toBe("correct>cards");
  });
  it("в играх слова повторяются, но не быстрее двух ответов в секунду", () => {
    expect(checkPlausibility(session({ kind: "speed", cards: 100, durationSec: 60 }), info)).toBeNull();
    expect(checkPlausibility(session({ kind: "speed", cards: 500, durationSec: 60 }), info)).toBe("too-fast");
  });
  it("раунд игры — тренировка от 10 ответов: один ответ и минута ожидания не дают день в орбиту", () => {
    expect(checkPlausibility(session({ kind: "speed", cards: 3, correct: 3, durationSec: 60 }), info)).toBe("too-few");
    expect(checkPlausibility(session({ kind: "speed", cards: 10, correct: 4, durationSec: 60 }), info)).toBeNull();
  });
});

describe("разбор запроса", () => {
  const good = { id: "abc12345-0000", kind: "review", collectionIds: ["a", "a", "b"], cards: 5, durationSec: 60.4, timezone: "Europe/Oslo" };
  it("принимает корректный запрос и убирает повторы наборов", () => {
    const r = parseSession(good);
    expect(r.ok && r.session.collectionIds).toEqual(["a", "b"]);
    expect(r.ok && r.session.durationSec).toBe(60);
  });
  it("отклоняет мусор", () => {
    expect(parseSession(null).ok).toBe(false);
    expect(parseSession({ ...good, id: "x" }).ok).toBe(false);
    expect(parseSession({ ...good, kind: "cheat" }).ok).toBe(false);
    expect(parseSession({ ...good, cards: -1 }).ok).toBe(false);
    expect(parseSession({ ...good, cards: 1.5 }).ok).toBe(false);
    expect(parseSession({ ...good, collectionIds: [] }).ok).toBe(false);
    expect(parseSession({ ...good, collectionIds: ["../users/x"] }).ok).toBe(false);
    expect(parseSession({ ...good, durationSec: "60" }).ok).toBe(false);
  });
  it("кривой часовой пояс не роняет разбор — UTC", () => {
    const r = parseSession({ ...good, timezone: "Nowhere/Land" });
    expect(r.ok && r.session.timezone).toBe("UTC");
  });
});
