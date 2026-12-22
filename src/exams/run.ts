// Ход экзамена на экране (docs/specs/15-words-tab.md, С7.2): ответы, оставшееся время, разбор ошибок.
// Чистые функции — их проверяют тесты; экран (pages/exam/ExamPage.tsx) только рисует
import type { Answer, QuestionView, ReviewItem } from "../../server/core/exam";

// Ответы начатого экзамена — в памяти вкладки, по id экзамена: вышел на «Слова» и вернулся — продолжаешь с того же
// вопроса. Перезагрузка их стирает (сервер отдаст те же вопросы, ответы придётся дать заново): на устройство
// не пишем — правильных ответов у клиента нет, а неотправленный экзамен через 60 минут всё равно провал
export interface Draft {
  answers: Answer[];
  index: number;
}
const drafts = new Map<string, Draft>();

export const readDraft = (id: string, total: number): Draft => {
  const d = drafts.get(id);
  if (!d || d.answers.length !== total) return { answers: Array<Answer>(total).fill(null), index: 0 };
  return { answers: [...d.answers], index: Math.min(d.index, total) };
};
export const saveDraft = (id: string, draft: Draft) => drafts.set(id, { answers: [...draft.answers], index: draft.index });
export const dropDraft = (id: string) => drafts.delete(id);

/** Ответ на вопрос: вариант — номер, письменный — текст без пробелов по краям; пусто или «Не знаю» — null */
export function answerOf(q: QuestionView, raw: number | string | null): Answer {
  if (raw === null) return null;
  if (q.options) return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < q.options.length ? raw : null;
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  return text ? text.slice(0, 100) : null;
}

/** Осталось до срока, «мм:сс»; меньше нуля — 00:00 */
export function formatLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface Mistake {
  index: number;
  kind: QuestionView["kind"];
  prompt: string;
  given: string | null; // что ответил человек, текстом; null — без ответа
  expected: string;
}

/** Разбор: только ошибки, ответы — словами (у вариантов сервер присылает номер) */
export function examMistakes(questions: readonly QuestionView[], review: readonly ReviewItem[]): Mistake[] {
  const text = (q: QuestionView, a: Answer | number | string): string | null => {
    if (a === null || a === undefined) return null;
    if (typeof a === "number") return q.options?.[a] ?? null;
    return a;
  };
  return review.flatMap((r, index) => {
    const q = questions[index];
    if (!q || r.ok) return [];
    return [{ index, kind: q.kind, prompt: q.prompt, given: text(q, r.given), expected: text(q, r.expected) ?? "" }];
  });
}
