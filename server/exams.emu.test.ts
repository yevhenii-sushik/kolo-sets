// Экзамены уровней на эмуляторах Firebase (docs/specs/15-words-tab.md, С6): настоящий токен, транзакции.
// Запуск: npm run test:emu
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import startFn from "../netlify/functions/exam-start";
import finishFn from "../netlify/functions/exam-finish";
import cleanupFn from "../netlify/functions/account-cleanup";
import type { Answer, StoredQuestion } from "./core/exam";
import { adminAuth, db } from "./admin";

const UID = "exam-user";
let token = "";

async function idToken(uid: string): Promise<string> {
  const custom = await adminAuth().createCustomToken(uid);
  const res = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }) },
  );
  return (await res.json()).idToken;
}

const call = async (fn: (r: Request) => Promise<Response>, body: unknown, auth = token) => {
  const res = await fn(
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
};

const start = (level: string, course = "nb") => call(startFn, { course, level });
const finish = (id: string, answers: Answer[]) => call(finishFn, { id, answers });

const user = () => db().doc(`users/${UID}`);
const profile = async () => (await user().get()).data() ?? {};
const stored = async (id: string) => (await user().collection("exams").doc(id).get()).data()!;

// Ответы знающего человека: right первых вопросов верно, остальные — мимо
async function answersFor(id: string, right = Infinity): Promise<Answer[]> {
  const qs = (await stored(id)).questions as StoredQuestion[];
  return qs.map((q, i) => {
    const ok = i < right;
    if (q.kind === "write") return ok ? q.accepted![0] : "zzzzzz";
    return ok ? q.correct! : (q.correct! + 1) % 4;
  });
}

const HOUR = 3_600_000;

beforeAll(async () => {
  await adminAuth().createUser({ uid: UID }).catch(() => {});
  token = await idToken(UID);
});

beforeEach(async () => {
  const exams = await user().collection("exams").get();
  await Promise.all(exams.docs.map((d) => d.ref.delete()));
  await user().set({ username: "", displayName: "QA" });
});

describe("POST /api/exam-start", () => {
  it("без входа — 401, мусор — 400, курс без экзаменов — no-exam", async () => {
    expect((await call(startFn, { course: "nb", level: "a1" }, "")).status).toBe(401);
    expect((await start("c1")).status).toBe(400);
    expect(await start("a1", "en")).toEqual({ status: 400, body: { error: "no-exam" } });
  });

  it("экзамен A1: 40 вопросов без ответов; ответы — только в базе", async () => {
    const { status, body } = await start("a1");
    expect(status).toBe(200);
    expect(body).toMatchObject({ course: "nb", level: "a1", levels: ["a1"], total: 40, passPercent: 80 });
    expect(new Date(body.expiresAt).getTime() - new Date(body.startedAt).getTime()).toBe(HOUR);
    const text = JSON.stringify(body.questions);
    expect(text).not.toContain("correct");
    expect(text).not.toContain("accepted");
    const exam = await stored(body.id);
    expect(exam.status).toBe("open");
    expect((exam.questions as StoredQuestion[]).every((q) => (q.kind === "write" ? q.accepted?.length : q.correct !== undefined))).toBe(true);
  });

  it("открытый экзамен того же уровня отдаётся снова, другой уровень — exam-open", async () => {
    const first = await start("a1");
    const again = await start("a1");
    expect(again.body).toMatchObject({ id: first.body.id, resumed: true });
    expect(again.body.questions).toEqual(first.body.questions);
    expect(await start("a2")).toMatchObject({ status: 409, body: { error: "exam-open", id: first.body.id, level: "a1" } });
  });

  it("сборный «сразу на B2»: A1+A2+B1, 60 вопросов поровну", async () => {
    const { body } = await start("b1");
    expect(body).toMatchObject({ levels: ["a1", "a2", "b1"], total: 60 });
    for (const l of ["a1", "a2", "b1"]) expect(body.questions.filter((q: { level: string }) => q.level === l)).toHaveLength(20);
  });

  it("подтверждён A1: экзамен A2 — только A2, A1 — already-confirmed", async () => {
    await user().set({ courseLevels: { nb: { level: "a1", at: Timestamp.now() } } }, { merge: true });
    expect(await start("a1")).toEqual({ status: 409, body: { error: "already-confirmed" } });
    expect((await start("a2")).body).toMatchObject({ levels: ["a2"], total: 40 });
  });
});

describe("POST /api/exam-finish", () => {
  it("сдал: уровень в профиле, срок пересдачи снят, второй раз не сдать", async () => {
    await user().set({ examRetryAt: { nb: Timestamp.fromMillis(Date.now() - 1000) } }, { merge: true });
    const { body: exam } = await start("a1");
    const res = await finish(exam.id, await answersFor(exam.id, 32));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "passed", correct: 32, total: 40, percent: 80, level: "a1", courseLevel: { level: "a1" } });
    expect(res.body.review).toHaveLength(40);
    const p = await profile();
    expect(p.courseLevels.nb.level).toBe("a1");
    expect(p.examRetryAt).toEqual({});
    expect((await stored(exam.id)).status).toBe("passed");

    expect(await finish(exam.id, await answersFor(exam.id))).toEqual({ status: 409, body: { error: "finished" } });
    // Следующий уровень — сразу, без ожидания
    expect((await start("a2")).status).toBe(200);
  });

  it("провал: пересдача через сутки, раньше — retry-later; уровень не меняется", async () => {
    const { body: exam } = await start("a1");
    const before = Date.now();
    const res = await finish(exam.id, await answersFor(exam.id, 31));
    expect(res.body).toMatchObject({ status: "failed", correct: 31, percent: 77 });
    const retry = new Date(res.body.retryAt).getTime();
    expect(retry).toBeGreaterThanOrEqual(before + 24 * HOUR);
    expect(retry).toBeLessThan(before + 24 * HOUR + 60_000);
    const p = await profile();
    expect(p.courseLevels).toBeUndefined();
    expect(p.examRetryAt.nb.toMillis()).toBe(retry);
    expect(await start("a1")).toEqual({ status: 429, body: { error: "retry-later", retryAt: res.body.retryAt } });
    expect((await start("a2")).status).toBe(429);
  });

  it("позже 60 минут — expired, провал и пересдача через сутки после срока", async () => {
    const { body: exam } = await start("a1");
    const expiresAt = Date.now() - 5 * 60_000; // срок и запас прошли
    await user().collection("exams").doc(exam.id).update({ expiresAt: Timestamp.fromMillis(expiresAt) });
    const res = await finish(exam.id, await answersFor(exam.id));
    expect(res).toEqual({ status: 410, body: { error: "expired", retryAt: new Date(expiresAt + 24 * HOUR).toISOString() } });
    expect((await stored(exam.id)).status).toBe("expired");
    expect((await profile()).courseLevels).toBeUndefined();
  });

  it("брошенный экзамен после срока: при новом старте — провал и ожидание", async () => {
    const { body: exam } = await start("a1");
    const expiresAt = Date.now() - 3 * HOUR;
    await user().collection("exams").doc(exam.id).update({ expiresAt: Timestamp.fromMillis(expiresAt) });
    const res = await start("a2");
    expect(res).toEqual({ status: 429, body: { error: "retry-later", retryAt: new Date(expiresAt + 24 * HOUR).toISOString() } });
    expect((await stored(exam.id)).status).toBe("expired");
    expect((await profile()).examRetryAt.nb).toBeTruthy();
  });

  it("чужой или несуществующий экзамен — not-found", async () => {
    expect(await finish("nope123", [])).toEqual({ status: 404, body: { error: "not-found" } });
    expect((await call(finishFn, { id: "../x", answers: [] })).status).toBe(400);
  });

  it("сборный сдан — подтверждён верхний уровень", async () => {
    const { body: exam } = await start("a2");
    const res = await finish(exam.id, await answersFor(exam.id));
    expect(res.body).toMatchObject({ status: "passed", total: 60, percent: 100, courseLevel: { level: "a2" } });
    expect((await profile()).courseLevels.nb.level).toBe("a2");
  });
});

describe("удаление аккаунта", () => {
  it("account-cleanup удаляет экзамены", async () => {
    await start("a1");
    expect((await user().collection("exams").get()).size).toBe(1);
    expect((await call(cleanupFn, {})).status).toBe(200);
    expect((await user().collection("exams").get()).size).toBe(0);
  });
});
