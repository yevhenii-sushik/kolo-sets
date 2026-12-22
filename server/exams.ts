// Экзамены уровней в базе (docs/specs/15-words-tab.md, С6): users/{uid}/exams/{id} — вопросы с ответами, пишет и
// читает только сервер; итог — в профиле (courseLevels, examRetryAt), тоже только сервер (firestore.rules)
import { randomInt } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "./admin";
import {
  EXAM_COURSES,
  PASS_PERCENT,
  buildExam,
  cleanAnswers,
  confirmedLevel,
  examLevels,
  expiresAfter,
  gradeExam,
  isLate,
  questionView,
  retryAfter,
  type ExamLevel,
  type FinishInput,
  type StartInput,
  type StoredQuestion,
} from "./core/exam";
import { examBank } from "./core/examBank";
import type { Reply } from "./progress";

type Doc = FirebaseFirestore.DocumentData;
type Tx = FirebaseFirestore.Transaction;
type Ref = FirebaseFirestore.DocumentReference;

// Случайность для вопросов — криптографическая: по Math.random не угадать порядок вариантов
const cryptoRand = () => randomInt(0, 2 ** 47) / 2 ** 47; // randomInt берёт диапазон меньше 2^48

const toDate = (v: unknown): Date | null => (v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : null);
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

// Карты профиля пишем целиком (mergeFields заменяет вложенную карту, как writeProfile в server/progress.ts),
// поэтому берём прежние ключи других курсов как есть
const mapOf = (v: unknown): Record<string, unknown> => (isRecord(v) ? { ...v } : {});

const retryAtOf = (profile: Doc | undefined, course: string) => toDate(mapOf(profile?.examRetryAt)[course]);

const writeProfile = (tx: Tx, ref: Ref, patch: Record<string, unknown>) => tx.set(ref, patch, { mergeFields: Object.keys(patch) });

function startView(id: string, exam: Doc, resumed: boolean) {
  const questions = (exam.questions as StoredQuestion[]).map(questionView);
  return {
    id,
    course: exam.course,
    level: exam.level,
    levels: exam.levels,
    startedAt: toDate(exam.startedAt)?.toISOString(),
    expiresAt: toDate(exam.expiresAt)?.toISOString(),
    total: questions.length,
    passPercent: PASS_PERCENT,
    questions,
    ...(resumed ? { resumed: true } : {}),
  };
}

// Экзамен, не отправленный в срок, — провал с нулём; пересдача — через сутки после срока
const expiredPatch = (expiresAt: Date) => ({
  status: "expired",
  correct: 0,
  percent: 0,
  finishedAt: Timestamp.fromDate(expiresAt),
});

// POST /api/exam-start
export async function startExam(uid: string, input: StartInput, now = new Date(), rand = cryptoRand): Promise<Reply> {
  const course = EXAM_COURSES[input.course];
  const bank = course && examBank(input.course, course.translation);
  if (!bank) return { status: 400, body: { error: "no-exam" } };

  const store = db();
  const userRef = store.doc(`users/${uid}`);
  const exams = userRef.collection("exams");

  return store.runTransaction(async (tx): Promise<Reply> => {
    const profile = (await tx.get(userRef)).data();
    // Только по статусу (одно поле — без составного индекса); курс отбираем здесь
    const open = (await tx.get(exams.where("status", "==", "open"))).docs.filter((d) => d.get("course") === input.course);

    let retryAt = retryAtOf(profile, input.course);
    let expired = false;
    for (const doc of open) {
      const exam = doc.data();
      const expiresAt = toDate(exam.expiresAt) ?? now;
      if (isLate(expiresAt, now)) {
        tx.update(doc.ref, expiredPatch(expiresAt));
        const retry = retryAfter(expiresAt);
        if (!retryAt || retry > retryAt) retryAt = retry;
        expired = true;
        continue;
      }
      // Открытый экзамен того же уровня — те же вопросы: перезагрузкой страницы вопросы не перебрать
      if (exam.level === input.level) return { status: 200, body: startView(doc.id, exam, true) };
      return {
        status: 409,
        body: { error: "exam-open", id: doc.id, level: exam.level, expiresAt: expiresAt.toISOString() },
      };
    }
    if (expired && retryAt) {
      writeProfile(tx, userRef, { examRetryAt: { ...mapOf(profile?.examRetryAt), [input.course]: Timestamp.fromDate(retryAt) } });
    }
    if (retryAt && retryAt > now) return { status: 429, body: { error: "retry-later", retryAt: retryAt.toISOString() } };

    const levels = examLevels(confirmedLevel(profile?.courseLevels, input.course), input.level);
    if (!levels) return { status: 409, body: { error: "already-confirmed" } };

    const ref = exams.doc();
    const exam = {
      course: input.course,
      level: input.level,
      levels,
      status: "open",
      startedAt: Timestamp.fromDate(now),
      expiresAt: Timestamp.fromDate(expiresAfter(now)),
      questions: buildExam(bank, levels, rand),
    };
    tx.create(ref, exam);
    return { status: 200, body: startView(ref.id, exam, false) };
  });
}

// POST /api/exam-finish
export async function finishExam(uid: string, input: FinishInput, now = new Date()): Promise<Reply> {
  const store = db();
  const userRef = store.doc(`users/${uid}`);
  const examRef = userRef.collection("exams").doc(input.id);

  return store.runTransaction(async (tx): Promise<Reply> => {
    const [examSnap, profileSnap] = await Promise.all([tx.get(examRef), tx.get(userRef)]);
    const exam = examSnap.data();
    if (!exam) return { status: 404, body: { error: "not-found" } };
    // Сдать один экзамен дважды нельзя: статус проверяется и меняется в одной транзакции
    if (exam.status !== "open") return { status: 409, body: { error: "finished" } };

    const profile = profileSnap.data();
    const course = String(exam.course);
    const retryMap = mapOf(profile?.examRetryAt);
    const expiresAt = toDate(exam.expiresAt) ?? now;

    if (isLate(expiresAt, now)) {
      const retryAt = retryAfter(expiresAt);
      tx.update(examRef, expiredPatch(expiresAt));
      writeProfile(tx, userRef, { examRetryAt: { ...retryMap, [course]: Timestamp.fromDate(retryAt) } });
      return { status: 410, body: { error: "expired", retryAt: retryAt.toISOString() } };
    }

    const translation = EXAM_COURSES[course]?.translation;
    const bank = translation ? examBank(course, translation) : null;
    if (!bank) return { status: 400, body: { error: "no-exam" } };

    const questions = exam.questions as StoredQuestion[];
    const answers = cleanAnswers(input.answers, questions.length);
    const grade = gradeExam(questions, answers, bank);
    const level = exam.level as ExamLevel;

    tx.update(examRef, {
      status: grade.passed ? "passed" : "failed",
      answers,
      correct: grade.correct,
      total: grade.total,
      percent: grade.percent,
      finishedAt: Timestamp.fromDate(now),
    });

    const body: Record<string, unknown> = {
      status: grade.passed ? "passed" : "failed",
      correct: grade.correct,
      total: grade.total,
      percent: grade.percent,
      passPercent: PASS_PERCENT,
      level,
      review: grade.review,
    };

    if (grade.passed) {
      // Уровень только растёт: экзамен ниже подтверждённого не начать, но запись не понижаем и на всякий случай
      const levels = mapOf(profile?.courseLevels);
      const current = confirmedLevel(levels, course);
      const higher = current && !examLevels(current, level) ? current : null;
      if (!higher) levels[course] = { level, at: Timestamp.fromDate(now) };
      delete retryMap[course];
      writeProfile(tx, userRef, { courseLevels: levels, examRetryAt: retryMap });
      const at = higher ? toDate(mapOf(levels[course]).at) : now;
      body.courseLevel = { level: higher ?? level, at: at?.toISOString() ?? null };
    } else {
      const retryAt = retryAfter(now);
      writeProfile(tx, userRef, { examRetryAt: { ...retryMap, [course]: Timestamp.fromDate(retryAt) } });
      body.retryAt = retryAt.toISOString();
    }
    return { status: 200, body };
  });
}

// Удаление аккаунта: экзамены пишет только сервер, клиент их удалить не может
export async function deleteExams(uid: string): Promise<number> {
  const store = db();
  const exams = await store.collection(`users/${uid}/exams`).get();
  for (let i = 0; i < exams.docs.length; i += 400) {
    const batch = store.batch();
    exams.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return exams.size;
}
