// Экзамены уровней (docs/specs/15-words-tab.md, С6–С7). Вопросы и проверку держит сервер: клиент получает вопросы
// без ответов, а правильные — только в разборе после сдачи
import { ApiError, post } from "./http";
import type { Answer, ExamLevel, QuestionView, ReviewItem } from "../../server/core/exam";

export type { Answer, ExamLevel, QuestionView, ReviewItem } from "../../server/core/exam";

export interface ExamStart {
  id: string;
  course: string;
  level: ExamLevel;
  levels: ExamLevel[];
  startedAt: string;
  expiresAt: string;
  total: number;
  passPercent: number;
  questions: QuestionView[];
  resumed?: boolean; // открытый экзамен того же уровня: те же вопросы, срок идёт с первого начала
}

export interface ExamFinish {
  status: "passed" | "failed";
  correct: number;
  total: number;
  percent: number;
  passPercent: number;
  level: ExamLevel;
  courseLevel?: { level: ExamLevel; at: string | null };
  retryAt?: string;
  review: ReviewItem[];
}

// Отказы сервера, которые экран объясняет человеку (коды — server/exams.ts и netlify/functions/exam-*.ts)
export type ExamRefusal =
  | { code: "retry-later"; retryAt: string }
  | { code: "already-confirmed" }
  | { code: "exam-open"; level: ExamLevel; expiresAt: string }
  | { code: "expired"; retryAt: string }
  | { code: "finished" }
  | { code: "verify-email" }
  | { code: "unavailable" }; // нет такого экзамена, нет сети, сервер упал — «попробуй ещё раз»

export function refusalOf(err: unknown): ExamRefusal {
  const body = err instanceof ApiError ? err.body : undefined;
  const code = typeof body?.error === "string" ? body.error : "";
  const str = (k: string) => (typeof body?.[k] === "string" ? (body[k] as string) : "");
  if (code === "retry-later" && str("retryAt")) return { code, retryAt: str("retryAt") };
  if (code === "expired" && str("retryAt")) return { code, retryAt: str("retryAt") };
  if (code === "exam-open" && str("level")) return { code, level: str("level") as ExamLevel, expiresAt: str("expiresAt") };
  if (code === "already-confirmed" || code === "finished" || code === "verify-email") return { code };
  return { code: "unavailable" };
}

export const startExam = (course: string, level: ExamLevel) => post<ExamStart>("/api/exam-start", { course, level });

export const finishExam = (id: string, answers: Answer[]) => post<ExamFinish>("/api/exam-finish", { id, answers });
