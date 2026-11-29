import { Flag } from "lucide-react";
import { useI18n } from "../../contexts/I18nContext";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { Button, Modal } from "../../ui";

// Выход с середины. Начатое засчитывается от 10 ответов (server/core/counting.ts), поэтому окно не укоряет и не
// пугает потерей, а говорит, что будет: «Засчитаем 14 слов» или «До зачёта ещё 3 слова». Главная кнопка —
// «Продолжить», клик мимо окна и Esc тоже оставляют в тренировке: выйти можно только явно
export default function LeaveSessionDialog({
  open,
  done,
  total,
  left: leftText,
  answered,
  more,
  unit = "words",
  resumable = false,
  onStay,
  onLeave,
}: {
  open: boolean;
  done: number; // слов уже пройдено (в Блице — секунд)
  total: number;
  left?: string; // своя строка «осталось…» — у Блица секунды, а не слова
  answered: number; // сколько засчитается
  more: number; // сколько не хватает до зачёта; 0 — засчитается
  unit?: "words" | "answers";
  resumable?: boolean; // можно вернуться и продолжить с этого места
  onStay: () => void;
  onLeave: () => void;
}) {
  const { t, language } = useI18n();
  const l = t.words.session.leave;
  const lang = getLanguageInfo(language).htmlLang;
  const counted = more === 0;
  const verdict = counted
    ? plural(lang, answered, unit === "words" ? l.counted : l.countedAnswers)
    : plural(lang, more, unit === "words" ? l.more : l.moreAnswers);

  return (
    <Modal
      open={open}
      onClose={onStay}
      size="sm"
      footer={
        <>
          <Button variant="secondary" fullWidth onClick={onLeave}>
            {l.leave}
          </Button>
          <Button fullWidth onClick={onStay} autoFocus>
            {l.stay}
          </Button>
        </>
      }
    >
      <div className="grid justify-items-center gap-3 pt-2 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
          <Flag size={26} />
        </span>
        <h2 className="font-display text-2xl font-extrabold text-fg">{l.title}</h2>
        <div className="grid w-full gap-1.5">
          <div className="h-2.5 overflow-hidden rounded-full bg-track">
            <div className="h-full rounded-full bg-accent" style={{ width: `${total > 0 ? Math.round((done / total) * 100) : 0}%` }} />
          </div>
          <p className="text-sm font-semibold text-fg">{leftText ?? plural(lang, Math.max(0, total - done), l.left)}</p>
        </div>
        <p className="text-sm text-muted">{verdict}</p>
        <p className="text-xs text-faint">{!counted && resumable ? l.resume : l.kept}</p>
      </div>
    </Modal>
  );
}
