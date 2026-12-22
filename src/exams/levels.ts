// Уровни курса и экзамены на стороне клиента (docs/specs/15-words-tab.md, С7). Считает только, что показать:
// какой уровень открыт, какой экзамен его открывает, когда можно пересдать. Решает всё сервер (server/exams.ts):
// закрытый уровень здесь — подсказка интерфейса, а не защита. Константы и правила покрытия — из server/core/exam.ts,
// чтобы клиент и сервер не разошлись в «сколько вопросов» и «какие уровни в сборном»
import {
  COMBINED_TOTAL,
  EXAM_COURSES,
  EXAM_LEVELS,
  EXAM_MINUTES,
  PASS_PERCENT,
  SINGLE_TOTAL,
  confirmedLevel,
  examLevels,
  isExamLevel,
  type ExamLevel,
} from "../../server/core/exam";
import type { PresetLevel } from "../presets/levels";

export { EXAM_MINUTES, PASS_PERCENT, isExamLevel, type ExamLevel };

// Уровни закрываются только у курсов с экзаменами: пока это норвежский с русским (решение 2026-12-22)
export const hasExams = (course: string | undefined): boolean => !!course && course in EXAM_COURSES;

const rank = (l: ExamLevel) => EXAM_LEVELS.indexOf(l);
export const toExamLevel = (l: PresetLevel): ExamLevel => l.toLowerCase() as ExamLevel;
export const toPresetLevel = (l: ExamLevel): PresetLevel => l.toUpperCase() as PresetLevel;

/** Экзамен: какой уровень подтверждает (так его зовёт сервер, `level` в /api/exam-start) и какие уровни покрывает */
export interface ExamPlan {
  level: ExamLevel;
  levels: ExamLevel[];
}

export type LevelState =
  | { kind: "free" } // курс без экзаменов — всё открыто
  | { kind: "confirmed" } // уровень подтверждён экзаменом
  | { kind: "open"; exam: ExamPlan } // открыт, но не подтверждён: его экзамен откроет следующий (у B2 — значок)
  | { kind: "locked"; exam: ExamPlan }; // закрыт: открывает экзамен уровня ниже, сборный — если ниже не подтверждено

/**
 * Состояние уровня курса. Открыты уровни до подтверждённого + 1, A1 — всем. Закрытый уровень T открывает экзамен,
 * подтверждающий T−1: при подтверждённом T−2 это обычный экзамен, иначе — сборный по всем неподтверждённым ниже T
 */
export function levelState(course: string | undefined, level: PresetLevel, confirmed: ExamLevel | null): LevelState {
  if (!hasExams(course)) return { kind: "free" };
  const l = toExamLevel(level);
  const top = confirmed ? rank(confirmed) + 1 : 0;
  if (confirmed && rank(l) <= rank(confirmed)) return { kind: "confirmed" };
  if (rank(l) <= top) return { kind: "open", exam: { level: l, levels: examLevels(confirmed, l) ?? [l] } };
  const below = EXAM_LEVELS[rank(l) - 1];
  return { kind: "locked", exam: { level: below, levels: examLevels(confirmed, below) ?? [below] } };
}

export const isLevelOpen = (course: string | undefined, level: PresetLevel, confirmed: ExamLevel | null) =>
  levelState(course, level, confirmed).kind !== "locked";

// Уровень, который экзамен откроет; у B2 выше ничего нет — он только подтверждается значком
export const unlocksLevel = (level: ExamLevel): ExamLevel | null => EXAM_LEVELS[rank(level) + 1] ?? null;

export const examTotal = (levels: readonly ExamLevel[]) => (levels.length > 1 ? COMBINED_TOTAL : SINGLE_TOTAL);
// Сколько верных нужно: ровно так считает сервер (correct * 100 >= total * PASS_PERCENT)
export const passCount = (total: number) => Math.ceil((total * PASS_PERCENT) / 100);

// «A1» или «A1–A2»: подпись экзамена
export const examRange = (levels: readonly ExamLevel[]) => {
  const first = levels[0]?.toUpperCase() ?? "";
  const last = levels[levels.length - 1]?.toUpperCase() ?? "";
  return first === last ? first : `${first}–${last}`;
};

// Дата из профиля: Timestamp Firestore, копия профиля из localStorage ({ seconds }) или строка из ответа сервера
export function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const o = v as { toDate?: () => Date; seconds?: unknown };
  if (typeof o.toDate === "function") return o.toDate();
  if (typeof o.seconds === "number") return new Date(o.seconds * 1000);
  if (typeof v === "string" || typeof v === "number") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

type Profile = Record<string, unknown> | null | undefined;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Подтверждённый уровень курса — только по courseLevels, который пишет сервер */
export const courseLevelOf = (profile: Profile, course: string | undefined): ExamLevel | null =>
  course ? confirmedLevel(profile?.courseLevels, course) : null;

/** Раньше этого времени экзамен курса не начать; прошедшее время — уже можно, null */
export function retryAtOf(profile: Profile, course: string | undefined, now: Date): Date | null {
  if (!course || !isRecord(profile?.examRetryAt)) return null;
  const at = toDate(profile.examRetryAt[course]);
  return at && at > now ? at : null;
}

/** Ответ сервера после экзамена (или отказ «рано») — в профиль на экране, не дожидаясь повторного чтения */
export interface ExamOutcome {
  courseLevel?: { level: ExamLevel; at: string | null };
  retryAt?: string | null; // null — пересдача не ждёт (экзамен сдан)
}

export function examProfilePatch(profile: Profile, course: string, outcome: ExamOutcome) {
  const patch: Record<string, unknown> = {};
  if (outcome.courseLevel) {
    const levels = isRecord(profile?.courseLevels) ? { ...profile.courseLevels } : {};
    levels[course] = { level: outcome.courseLevel.level, at: outcome.courseLevel.at };
    patch.courseLevels = levels;
  }
  if (outcome.retryAt !== undefined) {
    const retry = isRecord(profile?.examRetryAt) ? { ...profile.examRetryAt } : {};
    if (outcome.retryAt) retry[course] = outcome.retryAt;
    else delete retry[course];
    patch.examRetryAt = retry;
  }
  return patch;
}

/** Когда пересдача: сегодня, завтра (сутки после провала — почти всегда завтра) или позже */
export function retryDay(at: Date, now: Date): "today" | "tomorrow" | "later" {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(at) - day(now)) / 86_400_000);
  return diff <= 0 ? "today" : diff === 1 ? "tomorrow" : "later";
}

/** Уровень, названный при первом входе (Course.pickedLevel), пока он ещё закрыт: его экзамен подсказываем */
export function pickedLockedLevel(course: string | undefined, picked: string | undefined, confirmed: ExamLevel | null): PresetLevel | null {
  if (!picked || !isExamLevel(picked)) return null;
  const level = toPresetLevel(picked);
  return levelState(course, level, confirmed).kind === "locked" ? level : null;
}
