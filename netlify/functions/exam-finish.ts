// POST /api/exam-finish — сдать ответы: сервер проверяет, пишет итог и уровень (docs/specs/15-words-tab.md, С6)
import { handler } from "../../server/http";
import { parseFinish } from "../../server/core/exam";
import { finishExam } from "../../server/exams";

// Блокировку не проверяем: начать экзамен заблокированный аккаунт не может, а начатый до блокировки доводим
export default handler(async (uid, body) => {
  const input = parseFinish(body);
  if (!input) return { status: 400, body: { error: "bad-request" } };
  return finishExam(uid, input);
});
