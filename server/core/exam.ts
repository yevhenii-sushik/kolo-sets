// Экзамены уровней курса (docs/specs/15-words-tab.md, С6): какие уровни покрывает экзамен, сборка вопросов,
// вид для клиента и проверка. Чистые функции без I/O; случайность — параметром, чтобы тесты были повторяемыми.
// Слова приходят банком (server/core/examBank.ts), а не импортом: клиент сможет брать отсюда типы и константы,
// не затягивая в свой бандл тысячи карточек
import { answerVariants, checkAnswer, normalizeAnswer } from "../../src/utils/answerCheck";

export const EXAM_LEVELS = ["a1", "a2", "b1", "b2"] as const;
export type ExamLevel = (typeof EXAM_LEVELS)[number];

// Курсы с уровнями и экзаменами и язык перевода в вопросах. Пока только норвежский с русским (решение 2026-12-22)
export const EXAM_COURSES: Record<string, { translation: string }> = { nb: { translation: "ru" } };

export const PASS_PERCENT = 80;
export const SINGLE_TOTAL = 40;
export const COMBINED_TOTAL = 60;
export const EXAM_MINUTES = 60;
// Ответ, отправленный за последние секунды, может прийти позже срока: сеть, сон телефона
export const FINISH_GRACE_MS = 2 * 60_000;
export const RETRY_MS = 24 * 60 * 60_000;
export const MAX_WRITTEN = 100;

export interface ExamWord {
  key: string; // <тема>/<id карточки> — по нему видно, откуда вопрос
  word: string;
  pos: string;
  translation: string;
}
export type ExamBank = Record<ExamLevel, readonly ExamWord[]>;

export type ExamKind = "pick-translation" | "pick-word" | "write";
// Виды идут по кругу — поровну
const KINDS: readonly ExamKind[] = ["pick-translation", "pick-word", "write"];

// Вопрос, как он лежит у сервера: с правильным вариантом (correct) или допустимыми словами (accepted)
export interface StoredQuestion {
  kind: ExamKind;
  level: ExamLevel;
  key: string;
  prompt: string;
  options?: string[];
  correct?: number;
  accepted?: string[];
}

// Вопрос для клиента — без ответа
export interface QuestionView {
  kind: ExamKind;
  level: ExamLevel;
  prompt: string;
  options?: string[];
}

export type Answer = number | string | null;

export interface ReviewItem {
  ok: boolean;
  given: Answer;
  expected: number | string; // номер верного варианта или слово, как на карточке
  close?: boolean; // засчитано «почти»: артикль, диакритика, опечатка
}

export interface Grade {
  correct: number;
  total: number;
  percent: number;
  passed: boolean;
  review: ReviewItem[];
}

export const isExamLevel = (v: unknown): v is ExamLevel => typeof v === "string" && (EXAM_LEVELS as readonly string[]).includes(v);
const rank = (l: ExamLevel) => EXAM_LEVELS.indexOf(l);

/**
 * Уровни, которые покрывает экзамен, подтверждающий level: от следующего за подтверждённым до level включительно.
 * Один уровень — обычный экзамен, несколько — сборный («сразу на B1» = A1+A2). null — level уже подтверждён
 */
export function examLevels(confirmed: ExamLevel | null, level: ExamLevel): ExamLevel[] | null {
  const from = confirmed ? rank(confirmed) + 1 : 0;
  return rank(level) < from ? null : EXAM_LEVELS.slice(from, rank(level) + 1);
}

// Сколько вопросов на уровень: 40 у обычного; 60 поровну у сборного, остаток — нижним уровням
export function splitTotal(levels: number): number[] {
  if (levels <= 1) return [SINGLE_TOTAL];
  const base = Math.floor(COMBINED_TOTAL / levels);
  return Array.from({ length: levels }, (_, i) => base + (i < COMBINED_TOTAL % levels ? 1 : 0));
}

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Два перевода (или два слова) «совпадают», если совпал хоть один вариант: «варить» и «варить, кипятить».
// Такое слово нельзя дать отвлекателем — верных ответов стало бы два
// Варианты строки считаются один раз: экзамен сравнивает слово со всем курсом (тысячи строк, конечное число)
const variantCache = new Map<string, Set<string>>();
const variantsOf = (s: string) => {
  let v = variantCache.get(s);
  if (!v) variantCache.set(s, (v = new Set(answerVariants(s))));
  return v;
};
const overlaps = (a: string, b: string) => {
  const va = variantsOf(a);
  for (const v of variantsOf(b)) if (va.has(v)) return true;
  return false;
};

// Три отвлекателя: той же части речи и того же уровня; если таких мало (местоимения, междометия) — любые слова уровня
function distractors(target: ExamWord, pool: readonly ExamWord[], field: "word" | "translation", rand: () => number): string[] {
  const picked: ExamWord[] = [];
  const fits = (w: ExamWord) =>
    w.key !== target.key &&
    !overlaps(w.translation, target.translation) &&
    !overlaps(w.word, target.word) &&
    !picked.some((p) => overlaps(p[field], w[field]));
  for (const group of [pool.filter((w) => w.pos === target.pos), pool]) {
    for (const w of shuffled(group, rand)) {
      if (picked.length === 3) break;
      if (fits(w)) picked.push(w);
    }
  }
  return picked.map((w) => w[field]);
}

/**
 * Вопросы экзамена: слова всех уровней levels (из банка — все слова уровня, не только добавленные), случайно,
 * без повторов написания; виды по кругу, порядок случайный
 */
export function buildExam(bank: ExamBank, levels: readonly ExamLevel[], rand: () => number): StoredQuestion[] {
  const used = new Set<string>();
  const counts = splitTotal(levels.length);
  const chosen: { level: ExamLevel; word: ExamWord }[] = [];
  levels.forEach((level, i) => {
    let left = counts[i];
    for (const word of shuffled(bank[level], rand)) {
      if (left === 0) break;
      const norm = normalizeAnswer(word.word);
      if (used.has(norm)) continue;
      used.add(norm);
      chosen.push({ level, word });
      left--;
    }
  });

  const all = EXAM_LEVELS.flatMap((l) => bank[l]);
  return shuffled(chosen, rand).map(({ level, word }, i): StoredQuestion => {
    const kind = KINDS[i % KINDS.length];
    const base = { kind, level, key: word.key };
    if (kind === "write") {
      // Синонимы: другое слово курса с тем же переводом тоже верно
      const accepted = [word.word, ...all.filter((w) => w.key !== word.key && overlaps(w.translation, word.translation)).map((w) => w.word)];
      return { ...base, prompt: word.translation, accepted: [...new Set(accepted)] };
    }
    const field = kind === "pick-translation" ? "translation" : "word";
    const options = distractors(word, bank[level], field, rand);
    const correct = Math.floor(rand() * (options.length + 1));
    options.splice(correct, 0, word[field]);
    return { ...base, prompt: kind === "pick-translation" ? word.word : word.translation, options, correct };
  });
}

export const questionView = (q: StoredQuestion): QuestionView => ({
  kind: q.kind,
  level: q.level,
  prompt: q.prompt,
  ...(q.options ? { options: q.options } : {}),
});

// Ответы клиента — в форму, которую понимает проверка: номер варианта, текст или «нет ответа»
export function cleanAnswers(raw: unknown, total: number): Answer[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: total }, (_, i) => {
    const a = list[i];
    if (typeof a === "number" && Number.isInteger(a) && a >= 0 && a < 4) return a;
    if (typeof a === "string" && a.trim()) return a.slice(0, MAX_WRITTEN);
    return null;
  });
}

/** Проверка: вариант — по номеру; письменный ответ — как в тесте (src/utils/answerCheck.ts), «почти» засчитывается */
export function gradeExam(questions: readonly StoredQuestion[], answers: readonly Answer[], bank: ExamBank): Grade {
  const review = questions.map((q, i): ReviewItem => {
    const given = answers[i] ?? null;
    if (q.kind !== "write") {
      return { ok: typeof given === "number" && given === q.correct, given, expected: q.correct ?? -1 };
    }
    const accepted = q.accepted ?? [];
    const expected = accepted[0] ?? "";
    if (typeof given !== "string") return { ok: false, given, expected };
    // Слово целиком другой карточки уровня — ошибка, а не опечатка
    const others = bank[q.level].map((w) => w.word);
    const verdicts = accepted.map((a) => checkAnswer(given, a, others).result);
    if (verdicts.includes("exact")) return { ok: true, given, expected };
    if (verdicts.includes("close")) return { ok: true, given, expected, close: true };
    return { ok: false, given, expected };
  });
  const correct = review.filter((r) => r.ok).length;
  const total = questions.length;
  return {
    correct,
    total,
    // Вниз: 79,5 % не должно выглядеть как сданные 80 %. Сдал ли — по точному сравнению
    percent: total ? Math.floor((correct * 100) / total) : 0,
    passed: total > 0 && correct * 100 >= total * PASS_PERCENT,
    review,
  };
}

// Опоздал ли ответ: срок плюс запас на сеть
export const isLate = (expiresAt: Date, now: Date) => now.getTime() > expiresAt.getTime() + FINISH_GRACE_MS;

export const expiresAfter = (startedAt: Date) => new Date(startedAt.getTime() + EXAM_MINUTES * 60_000);
export const retryAfter = (failedAt: Date) => new Date(failedAt.getTime() + RETRY_MS);

export interface StartInput {
  course: string;
  level: ExamLevel;
}
export interface FinishInput {
  id: string;
  answers: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function parseStart(body: unknown): StartInput | null {
  if (!isRecord(body) || typeof body.course !== "string" || !isExamLevel(body.level)) return null;
  return { course: body.course, level: body.level };
}

export function parseFinish(body: unknown): FinishInput | null {
  if (!isRecord(body) || typeof body.id !== "string" || !/^[A-Za-z0-9]{1,40}$/.test(body.id)) return null;
  if (!Array.isArray(body.answers) || body.answers.length > COMBINED_TOTAL) return null;
  return { id: body.id, answers: body.answers };
}

// Подтверждённый уровень курса из профиля (courseLevels: { nb: { level: "a2", at } }); чужую форму не признаём
export function confirmedLevel(courseLevels: unknown, course: string): ExamLevel | null {
  if (!isRecord(courseLevels)) return null;
  const entry = courseLevels[course];
  return isRecord(entry) && isExamLevel(entry.level) ? entry.level : null;
}
