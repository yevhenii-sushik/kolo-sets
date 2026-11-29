// Плановая функция Netlify, раз в 15 минут: push-напоминания тем, кому сейчас время по их поясу и кто сегодня ещё
// не занимался (шаг 10 в docs/specs/06-audit-fixes.md). По адресу её не вызвать — Netlify запускает её только по
// расписанию и только на опубликованной выкладке (не на превью)
import { sendReminders } from "../../server/push";

export default async () => {
  try {
    const run = await sendReminders();
    // В журнал — только запуски, где что-то произошло: иначе 96 одинаковых строк в сутки
    if (run.sent + run.failed + run.forgotten > 0) console.log("[push-reminders]", JSON.stringify(run));
  } catch (err) {
    console.error("[push-reminders] failed", err);
  }
};

// Минуты в интерфейсе — 00, 15, 30, 45: запуск попадает ровно на каждое из них
export const config = { schedule: "*/15 * * * *" };
