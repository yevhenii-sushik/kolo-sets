// POST /api/exam-start — начать экзамен уровня курса или продолжить открытый (docs/specs/15-words-tab.md, С6)
import { handler } from "../../server/http";
import { parseStart } from "../../server/core/exam";
import { startExam } from "../../server/exams";
import { standingOf } from "../../server/access";
import { canStudy } from "../../server/core/access";

export default handler(async (uid, body, token) => {
  const input = parseStart(body);
  if (!input) return { status: 400, body: { error: "bad-request" } };
  // Как и тренировки: аккаунт, заблокированный до подтверждения почты, экзамен не сдаёт (server/core/access.ts)
  if (!canStudy(await standingOf(token))) return { status: 403, body: { error: "verify-email" } };
  return startExam(uid, input);
});
