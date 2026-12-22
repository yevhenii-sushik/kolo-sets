import { useMemo, useState } from "react";
import { Languages } from "lucide-react";
import type { Card } from "../../types";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { getLanguageInfo } from "../../locales/languages";
import { capitalize, courseCodeFromLanguage, courseNameInline } from "../../courses/languages";
import { cx } from "../../ui";

// Объяснение слова на изучаемом языке и по кнопке — на родном (docs/specs/15-words-tab.md, С5б). Решение
// пользователя 2026-12-22: по умолчанию объяснение по-норвежски, родной — по кнопке или насовсем (настройка
// prefs.nativeExplanations, src/prefs/learning.ts). Насовсем можно включить прямо отсюда: после переключения рядом
// появляется «Всегда на русском» (и обратно — «Всегда по-норвежски», если русский уже стоит насовсем).
// Пометка «сначала попробуй понять по-норвежски» — в момент переключения, а не у каждого слова в списке: в наборе
// из 25 слов она стояла бы 25 раз. Языки не зашиты: подпись — по языку объяснения (язык перевода набора) и курса

export interface NativeExplanation {
  text: string;
  lang: string; // язык объяснения — язык перевода набора (collection.preset.lang)
}

// Объяснение на родном языке у карточки из своего набора: язык — из набора, где она лежит. Ищем по id среди
// наборов Kolo (только у них есть explanationNative), поэтому сессии и флэшкарты не передают набор отдельно
export function useNativeExplanation(card: Pick<Card, "id" | "explanationNative">): { native?: NativeExplanation; course: string } {
  const { allCollections, activeCourse } = useData();
  return useMemo(() => {
    const col = card.explanationNative ? allCollections.find((c) => c.preset && c.cards.some((x) => x.id === card.id)) : undefined;
    if (!col?.preset || !card.explanationNative) return { course: activeCourse?.id ?? "" };
    return {
      native: { text: card.explanationNative, lang: col.preset.lang },
      course: col.courseId ?? courseCodeFromLanguage(col.language),
    };
  }, [allCollections, activeCourse?.id, card.id, card.explanationNative]);
}

// «на русском», «по-норвежски» — внутри фразы. Падежа из названия языка не получить, поэтому готовые фразы —
// в переводах (words.explain.in); для языка без фразы — просто его название
export function useLangPhrase() {
  const { t, language } = useI18n();
  const locale = getLanguageInfo(language).htmlLang;
  const phrases = t.words.explain.in as Record<string, string | undefined>;
  return {
    phrase: (code: string) => phrases[code] ?? courseNameInline(code, locale),
    cap: (s: string) => capitalize(s, locale),
  };
}

/** Что показано сейчас: временный выбор поверх настройки и предложение сделать его постоянным */
export function useExplanationView() {
  const { prefs, setPrefs } = useData();
  const { user } = useAuth();
  const [override, setOverride] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const always = prefs.nativeExplanations;
  const showNative = override ?? always;
  return {
    showNative,
    always,
    // Переключили не так, как стоит в настройке, — предлагаем оставить так насовсем (настройка в аккаунте)
    offer: !!user && override !== null && override !== always,
    saved: saved && override === null,
    toggle: () => {
      setOverride(!showNative);
      setSaved(false);
    },
    keep: () => {
      setPrefs({ nativeExplanations: showNative });
      setOverride(null);
      setSaved(true);
    },
  };
}

export type ExplanationView = ReturnType<typeof useExplanationView>;

// Кнопки — тихие и низкие: объяснение главное, переключатель рядом с ним не спорит
const PILL =
  "inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-muted transition-colors hover:bg-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LINK =
  "inline-flex h-8 items-center rounded-full px-1 text-xs font-semibold text-accent-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Переключатель языка объяснения, «Всегда …» и пометка. canBack — есть ли объяснение на изучаемом, чтобы к нему вернуться */
export function ExplanationSwitch({
  view,
  nativeLang,
  course,
  canBack = true,
  align = "start",
}: {
  view: ExplanationView;
  nativeLang: string;
  course: string;
  canBack?: boolean;
  align?: "start" | "center";
}) {
  const { t } = useI18n();
  const x = t.words.explain;
  const { phrase, cap } = useLangPhrase();
  const shown = view.showNative ? nativeLang : course;
  const other = view.showNative ? course : nativeLang;
  const hint = view.showNative && !view.always && canBack;
  return (
    // Клик по кнопкам не переворачивает флэшкарту и не открывает правку слова
    <div className={cx("grid gap-1", align === "center" ? "justify-items-center text-center" : "justify-items-start")} onClick={(e) => e.stopPropagation()}>
      <div className={cx("flex flex-wrap items-center gap-x-2 gap-y-1", align === "center" && "justify-center")}>
        {(canBack || !view.showNative) && (
          <button type="button" className={PILL} onClick={view.toggle}>
            <Languages size={14} aria-hidden />
            {cap(phrase(other))}
          </button>
        )}
        {view.offer && (
          <button type="button" className={LINK} onClick={view.keep}>
            {x.always.replace("{lang}", phrase(shown))}
          </button>
        )}
        {view.saved && <span role="status" className="text-xs text-faint">{x.saved}</span>}
      </div>
      {hint && <p className="text-xs text-faint">{x.hint.replace("{lang}", phrase(course))}</p>}
    </div>
  );
}

/**
 * Объяснение карточки. Без объяснения на родном языке — просто абзац, как раньше. С ним — абзац на выбранном
 * языке и переключатель. Норвежского объяснения нет (числа, «ja», предлоги) — на его месте только кнопка
 */
export default function Explanation({
  text,
  native,
  course,
  className,
  align = "start",
  field,
}: {
  text: string;
  native?: NativeExplanation;
  course: string;
  className?: string; // абзац объяснения — как было на этом экране
  align?: "start" | "center";
  field?: string; // data-field: по нему CardListItem ставит курсор в нужное поле
}) {
  const view = useExplanationView();
  const hasTarget = text.trim() !== "";
  if (!native) return hasTarget ? <p dir="auto" data-field={field} className={className}>{text}</p> : null;
  const shown = view.showNative ? native.text : text;
  return (
    <div className={cx("grid gap-1.5", align === "center" ? "justify-items-center" : "justify-items-start")}>
      {shown && (
        <p dir="auto" lang={view.showNative ? native.lang : undefined} data-field={field} className={cx("w-full", className)}>
          {shown}
        </p>
      )}
      <ExplanationSwitch view={view} nativeLang={native.lang} course={course} canBack={hasTarget} align={align} />
    </div>
  );
}
