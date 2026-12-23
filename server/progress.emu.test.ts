// Функции целиком на эмуляторах Firebase: настоящий токен, транзакции, правила не участвуют (Admin SDK).
// Запуск: npm run test:emu
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import sessionFn from "../netlify/functions/session";
import achievementsFn from "../netlify/functions/achievements";
import syncFn from "../netlify/functions/progress-sync";
import goalFn from "../netlify/functions/orbit-goal";
import capsuleFn from "../netlify/functions/capsules-open";
import dustFn from "../netlify/functions/dust-spend";
import equipFn from "../netlify/functions/equip";
import cleanupFn from "../netlify/functions/account-cleanup";
import { addDays, dayKey } from "./core/time";
import { weekOf } from "./core/orbit";
import { adminAuth, db } from "./admin";
import { AchievementType } from "../src/types";

const UID = "qa-user";
let token = "";

async function idToken(uid: string): Promise<string> {
  const custom = await adminAuth().createCustomToken(uid);
  const res = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }) },
  );
  return (await res.json()).idToken;
}

const call = (fn: (r: Request) => Promise<Response>, body: unknown, auth = token) =>
  fn(
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body),
    }),
  );

const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, word: `w${i}`, translation: `t${i}` }));
let seq = 0;
const session = (over: Record<string, unknown> = {}) => ({
  id: `sess-${Date.now()}-${seq++}`,
  kind: "flashcards",
  collectionIds: ["set-a"],
  cards: 5,
  durationSec: 60,
  timezone: "Europe/Oslo",
  ...over,
});

beforeAll(async () => {
  await adminAuth().createUser({ uid: UID }).catch(() => {});
  token = await idToken(UID);
});

beforeEach(async () => {
  // Чистый профиль и два набора перед каждым тестом
  const user = db().doc(`users/${UID}`);
  for (const sub of ["sessions", "collections"]) {
    const snap = await user.collection(sub).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  }
  await user.set({ username: "qa", achievements: [], studyHistory: [], stats: {} });
  await user.collection("collections").doc("set-a").set({ name: "A", cards: cards(6) });
  await user.collection("collections").doc("set-b").set({ name: "B", cards: cards(6) });
});

describe("POST /api/session", () => {
  it("без токена — 401, с чужим мусором — 400", async () => {
    expect((await call(sessionFn, session(), "")).status).toBe(401);
    expect((await call(sessionFn, { kind: "cheat" })).status).toBe(400);
  });

  it("засчитывает тренировку: орбита, история, счётчики, журнал", async () => {
    const res = await call(sessionFn, session());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.progression.orbit.days).toHaveLength(1);
    expect(body.newAchievements).toContain(AchievementType.FIRST_STUDY);

    const profile = (await db().doc(`users/${UID}`).get()).data()!;
    expect(profile).not.toHaveProperty("currentStreak"); // дневной серии больше нет
    expect(profile.stats.flashcardSessions).toBe(1);
    expect(profile.studyHistory).toHaveLength(1);
    expect(profile.lastStudyDate).toBeInstanceOf(Timestamp);
    expect(profile.timezone).toBe("Europe/Oslo");
    expect((await db().collection(`users/${UID}/sessions`).get()).size).toBe(1);
  });

  it("повторная отправка той же тренировки не засчитывается дважды", async () => {
    const s = session();
    await call(sessionFn, s);
    const again = await (await call(sessionFn, s)).json();
    expect(again.duplicate).toBe(true);
    const profile = (await db().doc(`users/${UID}`).get()).data()!;
    expect(profile.stats.flashcardSessions).toBe(1);
    expect(profile.studyHistory[0].sessions).toBe(1);
  });

  it("неправдоподобная и с чужим набором — 422, профиль не меняется", async () => {
    expect((await call(sessionFn, session({ cards: 50, durationSec: 600 }))).status).toBe(422);
    expect((await call(sessionFn, session({ cards: 5, durationSec: 1 }))).status).toBe(422);
    expect((await call(sessionFn, session({ collectionIds: ["nope"] }))).status).toBe(422);
    const profile = (await db().doc(`users/${UID}`).get()).data()!;
    expect(profile.studyHistory).toEqual([]);
  });

  it("не больше шести тренировок в минуту", async () => {
    for (let i = 0; i < 6; i++) expect((await call(sessionFn, session())).status).toBe(200);
    expect((await call(sessionFn, session())).status).toBe(429);
  });

  it("раунд игры меньше чем из 10 ответов — 422: минута ожидания не даёт день в орбиту", async () => {
    expect((await call(sessionFn, session({ kind: "speed", cards: 3, correct: 3, durationSec: 60 }))).status).toBe(422);
    const profile = (await db().doc(`users/${UID}`).get()).data()!;
    expect(profile.studyHistory).toEqual([]);
  });

  it("игра даёт день в орбиту и не трогает счётчик флэшкарт", async () => {
    const body = await (await call(sessionFn, session({ kind: "speed", cards: 12, correct: 10, durationSec: 60 }))).json();
    expect(body.progression.orbit.days).toHaveLength(1);
    expect(body.stats.gamesPlayed).toBe(1);
    expect(body.stats.flashcardSessions).toBe(0);
  });
});

// Одно правило зачёта (core/counting.ts; docs/specs/06-audit-fixes.md, шаг 11)
describe("начатое засчитывается", () => {
  const profile = async () => (await db().doc(`users/${UID}`).get()).data()!;
  beforeEach(() => db().doc(`users/${UID}`).collection("collections").doc("set-a").set({ name: "A", cards: cards(20) }));

  it("ушёл с середины с десятью ответами — день, опыт и запись в журнале", async () => {
    const s = session({ kind: "perigee", cards: 14, correct: 12, partial: true });
    const body = await (await call(sessionFn, s)).json();
    expect(body.progression.orbit.days).toHaveLength(1);
    expect((await profile()).xpDay.amount).toBe(26);
    expect((await db().doc(`users/${UID}/sessions/${s.id}`).get()).data()).toMatchObject({ partial: true, cards: 14 });
  });

  it("девять ответов или карточка из одного слова в пустой день — 422, профиль и журнал не меняются", async () => {
    for (const over of [{ cards: 9, partial: true }, { cards: 1 }, { cards: 4, kind: "quiz", correct: 4 }, { cards: 6, practice: true }]) {
      const res = await call(sessionFn, session(over));
      expect([over, res.status, (await res.json()).error]).toEqual([over, 422, "too-few"]);
    }
    expect((await profile()).studyHistory).toEqual([]);
    expect((await db().collection(`users/${UID}/sessions`).get()).size).toBe(0);
  });

  it("после тренировки пара ответов даёт опыт, но не тренировку", async () => {
    await call(sessionFn, session({ cards: 12 }));
    const before = await profile();
    expect((await call(sessionFn, session({ cards: 2 }))).status).toBe(200);
    const after = await profile();
    expect(after.xp).toBe(before.xp + 2);
    expect(after.stats.flashcardSessions).toBe(1);
    expect(after.studyHistory[0]).toMatchObject({ sessions: 1, cardsStudied: 14 });
    expect(after.orbit).toEqual(before.orbit);
  });

  it("короткая сессия Perigee, пройденная до конца, засчитывается: её длину выбирает Kolo", async () => {
    expect((await call(sessionFn, session({ kind: "perigee", cards: 2, correct: 2 }))).status).toBe(200);
    expect((await profile()).orbit.days).toHaveLength(1);
  });
});

describe("POST /api/achievements", () => {
  it("открывает достижения за наборы и слова по данным сервера, один раз", async () => {
    // Медали считают только начатые слова (core/cards.ts) — у каждого слова здесь по одной оценке
    const started = (n: number) => cards(n).map((c) => ({ ...c, srsData: { interval: 1, repetitions: 1, totalReviews: 1 } }));
    const sets = db().doc(`users/${UID}`).collection("collections");
    await sets.doc("set-a").set({ name: "A", cards: started(6) });
    await sets.doc("set-b").set({ name: "B", cards: started(6) });
    const first = await (await call(achievementsFn, {})).json();
    expect(first.newAchievements).toEqual(expect.arrayContaining([AchievementType.FIRST_COLLECTION, AchievementType.CARDS_10]));
    expect(first.newAchievements).not.toContain(AchievementType.NIGHT_OWL);
    expect(first.progression.xp.gained).toBeGreaterThan(0);
    expect((await db().doc(`users/${UID}`).get()).data()!.xp).toBe(first.progression.xp.total);
    const second = await (await call(achievementsFn, {})).json();
    expect(second.newAchievements).toEqual([]);
  });

  it("ни одного начатого слова (готовые наборы без тренировки) — только медаль за первый набор", async () => {
    const body = await (await call(achievementsFn, {})).json();
    expect(body.newAchievements).toEqual([AchievementType.FIRST_COLLECTION]);
  });
});

describe("опыт и орбиты", () => {
  const today = () => dayKey(new Date(), "Europe/Oslo");
  const profile = async () => (await db().doc(`users/${UID}`).get()).data()!;

  it("тренировка начисляет опыт и засчитывает день недели", async () => {
    const body = await (await call(sessionFn, session())).json();
    expect(body.progression.orbit).toMatchObject({ week: weekOf(today()), days: [today()], goalSet: false });
    expect(body.progression.xp.gained).toBeGreaterThan(5);
    const p = await profile();
    expect(p.xp).toBe(body.progression.xp.total);
    expect(p.orbit.days).toEqual([today()]);
    expect(p.xpDay).toEqual({ day: today(), amount: 5 });
  });

  it("синхронизация переводит старый профиль один раз и потом ничего не пишет", async () => {
    // Две прошлые недели по три дня и рекорд старых огоньков 12
    const week = weekOf(today());
    const days = [-14, -13, -12, -7, -6, -5].map((n) => addDays(week, n));
    await db()
      .doc(`users/${UID}`)
      .update({ longestStreak: 12, studyHistory: days.map((date) => ({ date, sessions: 1, cardsStudied: 20, timeSpent: 60 })) });

    const res = await call(syncFn, { timezone: "Europe/Oslo" });
    expect(res.status).toBe(200);
    const { progression } = await res.json();
    expect(progression.orbit).toMatchObject({ streak: 2, longest: 2, goalSet: false, week });
    expect(progression.xp).toMatchObject({ total: 120, levelUp: false });
    const first = await db().doc(`users/${UID}`).get();
    expect(first.data()!.legacyFlames).toBe(12);

    await call(syncFn, { timezone: "Europe/Oslo" });
    const second = await db().doc(`users/${UID}`).get();
    expect(second.updateTime?.toMillis()).toBe(first.updateTime?.toMillis());
    expect(second.data()!.xp).toBe(120);
  });

  it("цель недели: проверка, первый выбор сразу, следующий — с понедельника", async () => {
    expect((await call(goalFn, { goal: 2 })).status).toBe(400);
    expect((await call(goalFn, { goal: "5" })).status).toBe(400);
    expect((await call(goalFn, { goal: 5 }, "")).status).toBe(401);

    const first = await (await call(goalFn, { goal: 5, timezone: "Europe/Oslo" })).json();
    expect(first.progression.orbit).toMatchObject({ goal: 5, goalSet: true });
    const second = await (await call(goalFn, { goal: 4, timezone: "Europe/Oslo" })).json();
    expect(second.progression.orbit).toMatchObject({ goal: 5, nextGoal: 4 });
    expect((await profile()).orbit).toMatchObject({ goal: 5, nextGoal: 4, goalSet: true });
    // Вернуть прежнюю цель — поле nextGoal исчезает из базы, а не остаётся от прошлого раза
    await call(goalFn, { goal: 5, timezone: "Europe/Oslo" });
    expect((await profile()).orbit).not.toHaveProperty("nextGoal");
  });
});

// Пояс, где сейчас полдень. Ночью (0–5) и рано утром (5–7) первая тренировка даёт ещё и «Сову» или «Жаворонка»:
// с ними опыт переходит за 100, уровень 2 приносит вторую капсулу, и тест падал по ночам. Etc/GMT-N — это UTC+N
const noonZone = () => {
  const offset = 12 - new Date().getUTCHours(); // от −11 до +12, все такие пояса есть
  return offset >= 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
};

describe("капсулы, пыль и предметы", () => {
  const user = () => db().doc(`users/${UID}`);

  it("первая тренировка дарит капсулу, синхронизация — нет; открыть — предмет в инвентаре, капсул меньше", async () => {
    const timezone = noonZone();
    const sync = await (await call(syncFn, { timezone })).json();
    expect(sync.progression.capsules).toEqual({ count: 0, gained: 0 });
    expect((await call(capsuleFn, {})).status).toBe(409); // капсул ещё нет
    const { progression } = await (await call(sessionFn, session({ timezone }))).json();
    expect(progression.capsules).toEqual({ count: 1, gained: 1 });

    const res = await call(capsuleFn, {});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.item).toMatch(/^(sat|ring|bg|title)_/);
    expect(body.loot.capsules).toBe(0);
    const p = (await user().get()).data()!;
    expect(p.capsules).toBe(0);
    expect(p.pity + (["epic", "legendary"].includes(body.rarity) ? 1 : 0)).toBeLessThanOrEqual(1);
    expect(p.inventory[body.item].n).toBe(1);
    expect(p.inventory[body.item].at).toBeInstanceOf(Timestamp);
    expect((await call(capsuleFn, {})).status).toBe(409);
  });

  it("пыль: недостающий предмет и щит", async () => {
    await call(syncFn, { timezone: "Europe/Oslo" });
    await user().update({ dust: 300 });
    expect((await call(dustFn, { kind: "item", item: "sat_saturn" })).status).toBe(409); // эпический — нельзя
    expect((await call(dustFn, { kind: "item", item: "nope" })).status).toBe(400);
    expect((await call(dustFn, { kind: "potion" })).status).toBe(400);

    const crafted = await (await call(dustFn, { kind: "item", item: "sat_moon" })).json();
    expect(crafted).toMatchObject({ item: "sat_moon", cost: 40, loot: { dust: 260 } });
    const shield = await (await call(dustFn, { kind: "shield", timezone: "Europe/Oslo" })).json();
    expect(shield.progression.orbit.shields).toBe(1);
    expect(shield.loot.dust).toBe(140);
    const p = (await user().get()).data()!;
    expect(p).toMatchObject({ dust: 140, orbit: { shields: 1 } });
    expect(p.inventory.sat_moon.n).toBe(1);
  });

  it("надеть можно только своё; витрина — из своего", async () => {
    await user().update({ inventory: { sat_moon: { n: 1 } }, medals: ["collection_sky"] });
    expect((await call(equipFn, { slot: "satellite", item: "sat_mars" })).status).toBe(409);
    expect((await call(equipFn, { slot: "hat", item: "sat_moon" })).status).toBe(400);
    const on = await (await call(equipFn, { slot: "satellite", item: "sat_moon" })).json();
    expect(on.loot.equipped).toEqual({ satellites: ["sat_moon"], showcase: [] });
    const show = await (await call(equipFn, { showcase: ["collection_sky", "sat_moon"] })).json();
    expect(show.loot.equipped.showcase).toEqual(["collection_sky", "sat_moon"]);
    await call(equipFn, { slot: "satellite", item: null });
    expect((await user().get()).data()!.equipped).toEqual({ satellites: [], showcase: ["collection_sky", "sat_moon"] });
  });

  it("спутников на орбите — столько, сколько мест открыл уровень; старое поле читается", async () => {
    await user().update({ inventory: { sat_moon: { n: 1 }, sat_mars: { n: 1 } }, level: 4, equipped: { satellite: "sat_moon", showcase: [] } });
    expect((await call(equipFn, { satellites: ["sat_moon", "sat_mars"] })).status).toBe(409);
    expect((await call(equipFn, { satellites: "sat_moon" })).status).toBe(400);
    await user().update({ level: 5 });
    const two = await (await call(equipFn, { satellites: ["sat_moon", "sat_mars"] })).json();
    expect(two.loot.equipped).toEqual({ satellites: ["sat_moon", "sat_mars"], showcase: [] });
    expect((await user().get()).data()!.equipped).toEqual({ satellites: ["sat_moon", "sat_mars"], showcase: [] });
  });
});

describe("удаление аккаунта", () => {
  it("журнал тренировок удаляет сервер", async () => {
    await call(sessionFn, session());
    await call(sessionFn, session());
    expect((await db().collection(`users/${UID}/sessions`).get()).size).toBe(2);
    const res = await call(cleanupFn, {});
    expect(await res.json()).toEqual({ deleted: 2 });
    expect((await db().collection(`users/${UID}/sessions`).get()).size).toBe(0);
  });
});

describe("бета-тестеры", () => {
  it("первая тренировка: медаль, титул и кольцо — один раз; дату регистрации из Auth пишет синхронизация", async () => {
    const sync = await (await call(syncFn, { timezone: "Europe/Oslo" })).json();
    expect(sync.granted).toBeUndefined();
    const first = await (await call(sessionFn, session())).json();
    expect(first.granted).toEqual(["beta_tester"]);
    expect(first.loot.medals).toContain("beta_tester");
    const p = (await db().doc(`users/${UID}`).get()).data()!;
    expect(p.joinedAt).toBeInstanceOf(Timestamp);
    expect(p.inventory.title_beta_tester.n).toBe(1);
    expect(p.inventory.ring_beta.n).toBe(1);
    const second = await (await call(sessionFn, session())).json();
    expect(second.granted).toBeUndefined();
    expect((await call(equipFn, { slot: "ring", item: "ring_beta" })).status).toBe(200);
  });

  it("зарегистрировался после конца 2026 — ничего", async () => {
    await db().doc(`users/${UID}`).update({ joinedAt: Timestamp.fromMillis(Date.parse("2027-03-01")) });
    const r = await (await call(sessionFn, session())).json();
    expect(r.granted).toBeUndefined();
    expect((await db().doc(`users/${UID}`).get()).data()!.medals ?? []).not.toContain("beta_tester");
  });
});
