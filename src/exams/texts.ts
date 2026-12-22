import { useI18n } from "../contexts/I18nContext";
import { getLanguageInfo } from "../locales/languages";
import { plural } from "../utils/plural";
import { EXAM_MINUTES, PASS_PERCENT, examRange, examTotal, passCount, retryDay, type ExamPlan } from "./levels";

// Подписи экзамена, общие для карточки уровня, экрана экзамена и первого входа: название, «40 вопросов · нужно
// 80 % · 60 мин», «Снова — завтра в 14:00». Числа и время — в формате языка интерфейса
export function useExamTexts() {
  const { t, language } = useI18n();
  const ex = t.words.exam;
  const locale = getLanguageInfo(language).htmlLang;
  const percent = (p: number) => new Intl.NumberFormat(locale, { style: "percent" }).format(p / 100);
  const time = (d: Date) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(d);
  const combined = (plan: ExamPlan) => plan.levels.length > 1;
  return {
    ex,
    locale,
    percent,
    time,
    range: (plan: ExamPlan) => examRange(plan.levels),
    total: (plan: ExamPlan) => examTotal(plan.levels),
    /** «Экзамен A1» / «Сборный экзамен A1–A2» */
    title: (plan: ExamPlan) => (combined(plan) ? ex.titleCombined : ex.title).replace("{exam}", examRange(plan.levels)),
    /** Кнопка: «Сдать экзамен A1» / «Сдать сборный экзамен A1–A2» */
    take: (plan: ExamPlan) => (combined(plan) ? ex.takeCombined : ex.take).replace("{exam}", examRange(plan.levels)),
    /** «Сдай экзамен A1, чтобы открыть A2» */
    unlock: (plan: ExamPlan, level: string) =>
      (combined(plan) ? ex.unlockCombined : ex.unlock).replace("{exam}", examRange(plan.levels)).replace("{level}", level),
    /** «40 вопросов · нужно 80 % · 60 мин» */
    facts: (plan: ExamPlan) =>
      ex.facts
        .replace("{questions}", plural(locale, examTotal(plan.levels), ex.questions))
        .replace("{percent}", percent(PASS_PERCENT))
        .replace("{minutes}", String(EXAM_MINUTES)),
    passLine: (total: number) =>
      ex.rules.pass
        .replace("{percent}", percent(PASS_PERCENT))
        .replace("{count}", String(passCount(total)))
        .replace("{total}", String(total)),
    /** «Снова — завтра в 14:00» */
    retry: (at: Date, now = new Date()) => {
      const day = retryDay(at, now);
      if (day === "today") return ex.retryToday.replace("{time}", time(at));
      if (day === "tomorrow") return ex.retryTomorrow.replace("{time}", time(at));
      const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(at);
      return ex.retryLater.replace("{date}", date);
    },
  };
}
