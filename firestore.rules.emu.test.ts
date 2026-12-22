// Правила базы на эмуляторе Firestore. Запуск: npm run test:emu
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, deleteField, doc, FieldPath, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { cardsOf } from "./server/core/cards";

let env: RulesTestEnvironment;
const blank = {
  username: "qa",
  currentStreak: 0,
  longestStreak: 0,
  lastStudyDate: null,
  achievements: [],
  studyHistory: [],
  stats: { totalCards: 0, cardsLearned: 0, quizzesTaken: 0, flashcardSessions: 0, totalStudyTime: 0, perfectQuizzes: 0 },
};

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({
    projectId: "kolo-rules-test",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host, port: Number(port) },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = (uid: string) => env.authenticatedContext(uid).firestore();
const seed = (data: Record<string, unknown>) =>
  env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/alice"), data));

describe("профиль", () => {
  it("новый профиль — только с нулями", async () => {
    await assertSucceeds(setDoc(doc(as("alice"), "users/alice"), blank));
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, currentStreak: 1000 }));
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, achievements: ["streak_100"] }));
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, stats: { ...blank.stats, quizzesTaken: 50 } }));
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, xp: 0 }));
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, inventory: {} }));
    // Уровень курса по экзамену не вписать и при создании профиля (docs/specs/15-words-tab.md, С6)
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, courseLevels: { nb: { level: "b2", at: new Date() } } }));
    await assertFails(setDoc(doc(as("bob"), "users/bob"), { ...blank, examRetryAt: {} }));
  });

  it("владелец меняет имя, курсы и папки, но не прогресс", async () => {
    await seed(blank);
    const me = as("alice");
    await assertSucceeds(updateDoc(doc(me, "users/alice"), { displayName: "Alice", courses: [], activeCourseId: "nb", folders: [] }));
    for (const [field, value] of Object.entries({
      currentStreak: 99,
      longestStreak: 99,
      achievements: ["streak_100"],
      studyHistory: [{ date: "2026-11-06" }],
      lastStudyDate: new Date(),
      lastStudyDay: "2026-11-06",
      timezone: "UTC",
      "stats.flashcardSessions": 100,
      xp: 100000,
      level: 50,
      xpDay: { day: "2026-11-06", amount: 0 },
      weekXp: { week: "2026-11-02", amount: 9999 },
      "orbit.streak": 99,
      "orbit.shields": 2,
      orbitWeeks: [{ week: "2026-11-02", goal: 3, days: 7, closed: true }],
      legacyFlames: 365,
      capsules: 99,
      pity: 0,
      dust: 99999,
      "inventory.sat_gold": { n: 1 },
      "equipped.title": "legend",
      medals: ["legacy_flames"],
      courseLevels: { nb: { level: "b2", at: new Date() } },
      "courseLevels.nb.level": "b2",
      examRetryAt: {},
      "examRetryAt.nb": new Date(0),
    })) {
      await assertFails(updateDoc(doc(me, "users/alice"), { [field]: value }));
    }
  });

  it("чужой профиль недоступен", async () => {
    await seed(blank);
    await assertFails(getDoc(doc(as("mallory"), "users/alice")));
    await assertFails(updateDoc(doc(as("mallory"), "users/alice"), { displayName: "x" }));
  });
});

describe("журнал тренировок", () => {
  it("клиент читает и удаляет свой журнал, но не пишет в него", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/alice/sessions/s1"), { cards: 5 }));
    const me = as("alice");
    await assertSucceeds(getDoc(doc(me, "users/alice/sessions/s1")));
    await assertFails(setDoc(doc(me, "users/alice/sessions/s2"), { cards: 500 }));
    await assertFails(updateDoc(doc(me, "users/alice/sessions/s1"), { cards: 500 }));
    await assertSucceeds(deleteDoc(doc(me, "users/alice/sessions/s1")));
    await assertFails(getDoc(doc(as("mallory"), "users/alice/sessions/s1")));
  });
});

describe("подписки на push", () => {
  it("только сервер: владелец не читает, не пишет и не удаляет", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "users/alice/push/d1"), { endpoint: "https://fcm.googleapis.com/fcm/send/x" }),
    );
    const me = as("alice");
    await assertFails(getDoc(doc(me, "users/alice/push/d1")));
    await assertFails(setDoc(doc(me, "users/alice/push/d2"), { endpoint: "https://evil.example/" }));
    await assertFails(updateDoc(doc(me, "users/alice/push/d1"), { endpoint: "https://evil.example/" }));
    await assertFails(deleteDoc(doc(me, "users/alice/push/d1")));
  });
});

describe("экзамены", () => {
  // Документ экзамена хранит правильные ответы: клиент не читает его, не пишет и не удаляет (только сервер)
  it("клиент не видит и не правит свои экзамены", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "users/alice/exams/e1"), { course: "nb", level: "a1", status: "open", questions: [] }),
    );
    const me = as("alice");
    await assertFails(getDoc(doc(me, "users/alice/exams/e1")));
    await assertFails(setDoc(doc(me, "users/alice/exams/e2"), { course: "nb", level: "b2", status: "passed" }));
    await assertFails(updateDoc(doc(me, "users/alice/exams/e1"), { status: "passed" }));
    await assertFails(deleteDoc(doc(me, "users/alice/exams/e1")));
  });

  it("уровень и срок пересдачи, записанные сервером, не мешают владельцу править своё и не снимаются им", async () => {
    await seed({ ...blank, courseLevels: { nb: { level: "a1", at: new Date() } }, examRetryAt: { nb: new Date() } });
    const me = as("alice");
    await assertSucceeds(updateDoc(doc(me, "users/alice"), { displayName: "Alice" }));
    await assertFails(updateDoc(doc(me, "users/alice"), { courseLevels: deleteField() }));
    await assertFails(updateDoc(doc(me, "users/alice"), { examRetryAt: deleteField() }));
    await assertSucceeds(getDoc(doc(me, "users/alice")));
  });
});

describe("наборы", () => {
  it("владелец полностью управляет своими наборами", async () => {
    const me = as("alice");
    await assertSucceeds(setDoc(doc(me, "users/alice/collections/c1"), { name: "A", cards: [] }));
    await assertSucceeds(updateDoc(doc(me, "users/alice/collections/c1"), { courseId: "nb" }));
    await assertFails(getDoc(doc(as("mallory"), "users/alice/collections/c1")));
  });

  // Карточки картой и запись по одной (docs/specs/11-database.md, шаг 20): так пишет saveCollectionChanges
  it("два устройства правят разные карточки одного набора — выживают обе правки, одну карточку — последняя", async () => {
    const path = "users/alice/collections/c1";
    const [a, b, c, d] = ["5f0c-a1", "5f0c-b2", "5f0c-c3", "5f0c-d4"]; // id с дефисами, как у crypto.randomUUID
    const card = (id: string, pos: number, extra: Record<string, unknown> = {}) => ({ id, word: id, translation: "", pos, ...extra });
    await setDoc(doc(as("alice"), path), { name: "A", cards: { [a]: card(a, 0), [b]: card(b, 1), [d]: card(d, 3) } });

    // Телефон и ноутбук открыли набор, когда в нём было три слова, и пишут каждый своё
    const phone = env.authenticatedContext("alice").firestore();
    const laptop = env.authenticatedContext("alice").firestore();
    await assertSucceeds(updateDoc(doc(phone, path), new FieldPath("cards", a), card(a, 0, { interval: 3 }), "lastStudied", null));
    await assertSucceeds(updateDoc(doc(laptop, path), new FieldPath("cards", c), card(c, 2)));
    await updateDoc(doc(phone, path), new FieldPath("cards", b), card(b, 1, { translation: "phone" }));
    await updateDoc(doc(laptop, path), new FieldPath("cards", b), card(b, 1, { translation: "laptop" }));
    await updateDoc(doc(laptop, path), new FieldPath("cards", d), deleteField());

    const data = (await getDoc(doc(as("alice"), path))).data()!;
    const cards = cardsOf(data.cards);
    expect(cards.map((x) => x.id)).toEqual([a, b, c]);
    expect(cards[0].interval).toBe(3);
    expect(cards[1].translation).toBe("laptop");
    expect(data.name).toBe("A");
  });
});

describe("служебные коллекции сервера", () => {
  // Лимиты (rateLimits/{uid}) и счётчики админ-панели (adminStats) пишет только сервер: свой лимит не сбросить
  it("клиент не читает и не пишет лимиты и счётчики, даже свои", async () => {
    const me = as("alice");
    await assertFails(getDoc(doc(me, "rateLimits/alice")));
    await assertFails(setDoc(doc(me, "rateLimits/alice"), { support: { day: "2026-12-01", count: 0 } }));
    await assertFails(getDoc(doc(me, "adminStats/trials")));
    await assertFails(setDoc(doc(me, "adminStats/trials"), { deleted: 0 }));
  });
});
