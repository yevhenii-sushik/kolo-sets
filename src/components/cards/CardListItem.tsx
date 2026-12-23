import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { motion, useAnimate, useReducedMotion } from "framer-motion";
import { Flag, Pencil, Share2, Trash2 } from "lucide-react";
import { Card } from "../../types";
import { useI18n } from "../../contexts/I18nContext";
import { getLanguageInfo } from "../../locales/languages";
import { courseNameInline } from "../../courses/languages";
import { plural } from "../../utils/plural";
import { Badge, Button, IconButton, cx } from "../../ui";
import { WordDraft, trimWord } from "./WordFields";
import { POS_CODES, normalizePos, posLabel } from "../../data/partsOfSpeech";
import { DUR, tween } from "../../design/motion";
import Explanation, { useLangPhrase } from "./Explanation";
import AutoTextarea from "../ui/AutoTextarea";

interface CardListItemProps {
  card: Card;
  onSave: (cardData: Omit<Card, "id" | "srsData" | "createdAt">) => void;
  onDelete: () => void;
  onShare: () => void; // карточка картинкой для соцсетей (ShareCardModal)
  onReport?: () => void; // карточка из готового набора Kolo: ошибку можно отправить команде (ReportMistakeModal)
  highlighted?: boolean; // пришли к этой карточке из поиска на вкладке «Слова»
  courseCode: string; // язык курса — для подписей полей при правке
  nativeLang?: string; // язык перевода набора Kolo — на нём объяснение по кнопке (docs/specs/15-words-tab.md, С5б)
  dragHandle?: ReactNode; // язычок перетаскивания (сортируемая обёртка в CollectionEditPage); при правке не показываем
}

type FieldKey = keyof WordDraft;

// Поле правки на месте текста: тот же шрифт, что у текста карточки; отступ внутри по бокам погашен отступом снаружи
// (-mx-2), поэтому слово в поле стоит там же по горизонтали. По вертикали поля не наезжают друг на друга — между
// ними воздух (gap-2), иначе плашки слипались. Подложка проявляется (FIELD_HIDDEN → FIELD_SHOWN), а не возникает
const INLINE =
  "-mx-2 w-[calc(100%+1rem)] rounded-xl px-2 py-1.5 outline-none ring-accent transition-[background-color,box-shadow] duration-300 ease-out placeholder:text-hint focus:ring-2";
const FIELD_HIDDEN = "bg-transparent";
const FIELD_SHOWN = "bg-inset";
// То, чего на карточке не было (строка с частью речи и кнопками, пустые поля), проявляется с маленьким сдвигом
const appear = (delay = 0) => ({
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  transition: { ...tween(DUR.base), delay },
});

// Слово в списке набора: компактно — слово, часть речи, перевод, объяснение, пример, освоение.
// По нажатию (или карандашу) карточка сама становится формой (docs/specs/15-words-tab.md, 2.1): поля — на месте
// текста тем же шрифтом, рамка и отступы те же, высота меняется плавно. Раньше её мгновенно заменяла форма
// WordFields другой высоты и раскладки, и экран прыгал
export default function CardListItem({ card, onSave, onDelete, onShare, onReport, highlighted = false, courseCode, nativeLang, dragHandle }: CardListItemProps) {
  const { t, language } = useI18n();
  const e = t.words.editCollection;
  const f = e.fields;
  const [draft, setDraft] = useState<WordDraft | null>(null);
  const [fieldsShown, setFieldsShown] = useState(false);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduceMotion = useReducedMotion();
  const fieldRefs = useRef<Partial<Record<FieldKey, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const { phrase } = useLangPhrase();

  // Смена вида: запоминаем высоту, меняем содержимое сразу (flushSync), меряем новую и ведём высоту от старой
  // к новой. Верх карточки стоит на месте — она остаётся под пальцем, сдвигается только то, что ниже
  const morph = (next: WordDraft | null, focus?: () => void) => {
    const box = scope.current;
    const from = box?.offsetHeight ?? 0;
    flushSync(() => {
      setDraft(next);
      setFieldsShown(false);
    });
    focus?.();
    // Подложки полей — в следующем кадре: первый кадр формы рисуется без них, и переход их проявляет
    if (next) requestAnimationFrame(() => setFieldsShown(true));
    if (!box || reduceMotion) return;
    box.style.height = "";
    const to = box.offsetHeight;
    if (from === to) return;
    box.style.overflow = "hidden";
    animate(box, { height: [from, to] }, tween(DUR.slow)).then(() => {
      box.style.height = "";
      box.style.overflow = "";
    });
  };

  // field — куда нажали: курсор встаёт в это поле, а не всегда в слово
  const startEditing = (field: FieldKey = "word") =>
    morph(
      {
        word: card.word,
        translation: card.translation,
        partOfSpeech: normalizePos(card.partOfSpeech),
        explanation: card.explanation,
        example: card.example,
      },
      () => {
        const el = fieldRefs.current[field] ?? fieldRefs.current.word;
        // preventScroll — страница не прокручивается к полю: оно и так там, куда нажали
        el?.focus({ preventScroll: true });
        el?.setSelectionRange?.(el.value.length, el.value.length);
      },
    );

  const stopEditing = () => morph(null, () => editButtonRef.current?.focus({ preventScroll: true }));

  const valid = !!draft && !!draft.word.trim() && !!draft.translation.trim();
  const submit = () => {
    if (!draft || !valid) return;
    onSave(trimWord(draft));
    stopEditing();
  };
  const set = (key: FieldKey) => (ev: { target: { value: string } }) => setDraft((d) => (d ? { ...d, [key]: ev.target.value } : d));
  const bind = (key: FieldKey) => ({ id: `edit-${card.id}-${key}`, value: draft?.[key] ?? "", onChange: set(key) });
  const refTo = (key: FieldKey) => (el: HTMLInputElement | HTMLTextAreaElement | null) => {
    fieldRefs.current[key] = el;
  };

  const box = cx(
    "relative rounded-3xl border bg-surface transition-[border-color,box-shadow] duration-500",
    draft ? "border-accent" : highlighted ? "border-accent ring-4 ring-accent/20" : "border-line hover:border-accent/40",
  );

  if (draft) {
    const fieldBg = fieldsShown ? FIELD_SHOWN : FIELD_HIDDEN;
    const lang = courseNameInline(courseCode, getLanguageInfo(language).htmlLang);
    return (
      <div ref={scope} id={`card-${card.id}`} className={box}>
        <form
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            submit();
          }}
          onKeyDown={(ev) => {
            if (ev.key === "Escape") {
              ev.stopPropagation();
              stopEditing();
            }
            // В многострочном поле Enter — новая строка, сохранить — ⌘/Ctrl + Enter
            if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
              ev.preventDefault();
              submit();
            }
          }}
          className="p-5"
        >
          {/* Слово и перевод — на своих местах, тем же шрифтом; справа, где были значки, — пусто */}
          <div className="-my-1.5 grid gap-2">
            <input
              {...bind("word")}
              ref={refTo("word")}
              dir="auto"
              required
              aria-label={f.word}
              placeholder={f.word}
              className={cx(INLINE, fieldBg, "font-display text-xl font-extrabold text-fg")}
            />
            <input
              {...bind("translation")}
              ref={refTo("translation")}
              dir="auto"
              required
              aria-label={f.translation}
              placeholder={f.translation}
              className={cx(INLINE, fieldBg, "text-base font-medium text-accent-ink")}
            />
          </div>

          {/* Объяснение и пример — где были. 16 px, а не 14, как на карточке: иначе iOS увеличивает страницу */}
          <div className="mt-5 grid gap-2 leading-relaxed">
            <AutoTextarea
              {...bind("explanation")}
              inputRef={refTo("explanation")}
              dir="auto"
              aria-label={f.explanation.replace("{lang}", lang)}
              placeholder={f.explanation.replace("{lang}", lang)}
              className={cx(INLINE, fieldBg, "text-base text-muted")}
            />
            {/* Объяснение на родном языке — перевод текста Kolo: своё объяснение остаётся без него (editCard) */}
            {nativeLang && card.explanationNative && draft.explanation.trim() !== card.explanation.trim() && (
              <motion.p {...appear()} className="text-xs text-faint">{t.words.explain.editNote.replace("{lang}", phrase(nativeLang))}</motion.p>
            )}
            <AutoTextarea
              {...bind("example")}
              inputRef={refTo("example")}
              dir="auto"
              aria-label={f.example}
              placeholder={f.example}
              className={cx(INLINE, fieldBg, "text-base italic text-fg")}
            />
          </div>

          {/* Где была строка освоения — часть речи и кнопки */}
          <motion.div {...appear(0.05)} className="mt-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-4">
            <select
              {...bind("partOfSpeech")}
              aria-label={f.partOfSpeech}
              className="h-9 max-w-full rounded-full bg-inset px-3 text-base font-medium text-muted outline-none ring-accent focus:ring-2 sm:text-sm"
            >
              {/* Без части речи в списке видно само название поля — как подсказка в пустом поле */}
              <option value="">{f.partOfSpeech}</option>
              {POS_CODES.map((code) => (
                <option key={code} value={code}>
                  {t.words.pos[code]}
                </option>
              ))}
              {/* Значение не из списка (например, из импорта) — показываем, чтобы оно не потерялось */}
              {draft.partOfSpeech && !(POS_CODES as readonly string[]).includes(draft.partOfSpeech) && (
                <option value={draft.partOfSpeech}>{draft.partOfSpeech}</option>
              )}
            </select>
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" size="sm" onClick={stopEditing}>
                {t.cancel}
              </Button>
              <Button type="submit" size="sm" disabled={!valid}>
                {t.save}
              </Button>
            </div>
          </motion.div>
        </form>
      </div>
    );
  }

  // Объяснение на родном языке — у слов набора Kolo (язык — из набора); при правке объяснения оно уходит (editCard)
  const native = card.explanationNative && nativeLang ? { text: card.explanationNative, lang: nativeLang } : undefined;

  // Освоение — по интервалу повторения, максимум 5 делений
  const level = Math.min(5, card.srsData?.interval || 0);
  const total = card.srsData.totalReviews ?? 0;
  const accuracy = total > 0 && card.srsData.correctReviews != null ? Math.round((card.srsData.correctReviews / total) * 100) : null;

  return (
    <div
      ref={scope}
      id={`card-${card.id}`}
      // Нажали на перевод — курсор встанет в перевод, на пример — в пример
      onClick={(ev) => startEditing(((ev.target as HTMLElement).closest("[data-field]") as HTMLElement | null)?.dataset.field as FieldKey | undefined)}
      className={cx(box, "group cursor-pointer p-5")}
    >
      {dragHandle}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 dir="auto" data-field="word" className="font-display text-xl font-extrabold text-fg">{card.word}</h3>
            {card.partOfSpeech && <Badge>{posLabel(card.partOfSpeech, t.words.pos)}</Badge>}
          </div>
          <p dir="auto" data-field="translation" className="mt-0.5 text-base font-medium text-accent-ink">{card.translation}</p>
        </div>
        <div className="flex shrink-0 gap-0.5" onClick={(ev) => ev.stopPropagation()}>
          {onReport && (
            <IconButton size="sm" label={t.words.ready.report.action} onClick={onReport}>
              <Flag size={16} />
            </IconButton>
          )}
          <IconButton size="sm" label={t.words.share.action} onClick={onShare}>
            <Share2 size={16} />
          </IconButton>
          <IconButton ref={editButtonRef} size="sm" label={t.edit} onClick={() => startEditing()}>
            <Pencil size={16} />
          </IconButton>
          <IconButton size="sm" label={t.delete} onClick={onDelete}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      </div>

      {(card.explanation || card.example || native) && (
        <div className="mt-3 grid gap-1 text-sm leading-relaxed">
          <Explanation text={card.explanation} native={native} course={courseCode} field="explanation" className="text-muted" />
          {card.example && <p dir="auto" data-field="example" className="italic text-fg">{card.example}</p>}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
        <div className="flex items-center gap-1" title={t.words.collectionCard.masteryLevel} aria-label={`${t.words.collectionCard.masteryLevel}: ${level}/5`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={cx("h-1.5 w-5 rounded-full", i < level ? "bg-accent" : "bg-track")} />
          ))}
        </div>
        {total > 0 && (
          <p className="text-xs text-faint">
            {plural(getLanguageInfo(language).htmlLang, total, e.reviews)}
            {accuracy !== null && (
              <>
                {" · "}
                <span className={cx("font-semibold", accuracy >= 70 ? "text-success" : accuracy >= 40 ? "text-warning" : "text-danger")}>
                  {e.accuracy.replace("{n}", String(accuracy))}
                </span>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
