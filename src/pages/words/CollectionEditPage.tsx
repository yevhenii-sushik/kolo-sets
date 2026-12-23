import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { DUR, tween } from "../../design/motion";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence, useScroll, useTransform, useMotionValueEvent } from "framer-motion";
import { Card, Collection } from "../../types";
import { getCollection, createCard } from "../../utils/storage";
import type { ImportedWord } from "../../utils/importText";
import { downloadJSON } from "../../utils/exportImport";
import { buildBackup } from "../../backup/backup";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { useConfirm } from "../../hooks/useConfirm";
import { useToast } from "../../hooks/useToast";
import { Plus, Upload, Download, Pencil, ArrowUp, Layers, Play, CloudOff, RotateCw, Share2, Check } from "lucide-react";
import { Button, Card as UiCard, Heading, IconButton, Loading, Skeleton, Text, cx } from "../../ui";
import AutoTextarea, { blurDecides, nameKeys } from "../../components/ui/AutoTextarea";
import { getLanguageInfo } from "../../locales/languages";
import { courseCodeFromLanguage, courseNameInline } from "../../courses/languages";
import { plural } from "../../utils/plural";
import AddCardModal, { type CourseWord } from "../../components/AddCardModal";
import ImportCardsModal from "../../components/ImportCardsModal";
import CardListItem from "../../components/cards/CardListItem";
import ShareCardModal from "../../components/cards/ShareCardModal";
import ShareSetModal from "../../components/cards/ShareSetModal";
import ConfirmDialog from "../../components/ConfirmDialog";
import StudyModeModal from "../../components/cards/StudyModeModal";
import { SetPlanBar, SetPlanLegend } from "../../components/cards/SetPlanView";
import { setPlan } from "../../perigee/setPlan";
import { editCard } from "../../presets/build";
import ReportMistakeModal, { type ReportTarget } from "../../components/presets/ReportMistakeModal";
import Toast from "../../components/ui/Toast";
import { NavHeaderPortal } from "../layouts/navHeaderSlot";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// Короткое появление по шкале движения (src/design/motion.ts): страница и так проявляется при переходе
const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, ...tween(DUR.base) },
});

// ── Слово, которое можно перетащить (docs/specs/15-words-tab.md, 2.2). Тянуть — за язычок у верхнего края, как
// колоду на «Словах»: нажатие на саму карточку открывает правку ──
function SortableWord({ id, children }: { id: string; children: (handle: ReactNode) => ReactNode }) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, position: "relative", zIndex: isDragging ? 10 : "auto" }}
      className={isDragging ? "rounded-3xl shadow-xl" : undefined}
    >
      {children(
        <span
          {...attributes}
          {...listeners}
          aria-label={t.words.editCollection.drag}
          title={t.words.editCollection.drag}
          // Нажатие на язычок — не нажатие на карточку (иначе после перетаскивания открывалась бы правка)
          onClick={(ev) => ev.stopPropagation()}
          className="absolute inset-x-24 top-0 z-10 grid h-5 cursor-grab touch-none place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing"
        >
          <span className="h-1 w-9 rounded-full bg-track transition-colors group-hover:bg-faint/50" />
        </span>,
      )}
    </div>
  );
}

export default function CollectionEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const e = t.words.editCollection;
  const { confirm, confirmState, handleConfirm, handleCancel } = useConfirm();
  const { success, error, toastState, hideToast } = useToast();

  const { allCollections, allFolders, setCollections, saveCollection } = useData();

  // Набор уже есть в памяти (его загрузил DataContext) — показываем сразу, без скелетона,
  // а свежую версию из базы подтягиваем в фоне: вдруг слова меняли на другом устройстве
  const [collection, setCollectionState] = useState<Collection | null>(() => allCollections.find((c) => c.id === id) ?? null);
  const [loading, setLoading] = useState(() => !allCollections.some((c) => c.id === id));
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Пользователь уже поменял набор — фоновая загрузка не должна вернуть старую версию поверх
  const editedRef = useRef(false);

  // Каждая правка — сразу на экране и в общем списке (иначе главная, «Слова» и «Первые шаги» показывали старое
  // число слов), а запись — в фоне, без ожидания сети (docs/specs/06-audit-fixes.md, шаг 4). Раньше окно
  // переименования без сети не закрывалось; если сервер запись не принял — общее уведомление с «Повторить»
  const setCollection = (updated: Collection) => {
    editedRef.current = true;
    setCollectionState(updated);
    void saveCollection(updated);
  };
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showModes, setShowModes] = useState(false);
  // Набор по ссылке (docs/specs/07-shared-sets.md)
  const [showShareSet, setShowShareSet] = useState(false);
  // Название правят на месте (без окна): заголовок становится полем того же шрифта. null — не правят
  const [renameValue, setRenameValue] = useState<string | null>(null);
  // Подложка поля проявляется в следующем кадре, а не возникает вместе с полем
  const [renameShown, setRenameShown] = useState(false);
  const renaming = renameValue !== null;
  useEffect(() => {
    if (!renaming) return setRenameShown(false);
    const frame = requestAnimationFrame(() => setRenameShown(true));
    return () => cancelAnimationFrame(frame);
  }, [renaming]);

  // Большой заголовок тает по прокрутке, и в то же время (одна и та же позиция прокрутки, без
  // отдельных анимаций — от них была дёрганность) в шапке NavLayout проявляются название и кнопки.
  // Кнопка «наверх» — на более глубоком пороге.
  const { scrollY } = useScroll();
  const headerScrollOpacity = useTransform(scrollY, [0, 140], [1, 0]);
  const dockedOpacity = useTransform(scrollY, [90, 150], [0, 1]);
  const [isDocked, setIsDocked] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  useMotionValueEvent(scrollY, "change", (latest) => {
    setIsDocked(latest > 110);
    setShowScrollTop(latest > 500);
  });

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setLoadError(false);
    getCollection(id)
      .then((loaded) => {
        if (!alive) return;
        if (!loaded) {
          navigate("/");
          return;
        }
        if (editedRef.current) return;
        setCollectionState(loaded);
        setCollections((prev) => prev.map((c) => (c.id === loaded.id ? loaded : c)));
      })
      .catch((err) => {
        console.error("Не удалось загрузить набор", err);
        // Есть копия из памяти — молча остаёмся на ней; нет — экран ошибки с повтором
        if (alive) setLoadError(true);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, navigate, reloadKey, setCollections]);

  // Пришли из поиска на вкладке «Слова» (?card=<id>): прокручиваем к карточке и ненадолго подсвечиваем.
  // Параметр сразу убираем — при перезагрузке страница не прыгает снова
  const [searchParams, setSearchParams] = useSearchParams();
  const focusCardId = searchParams.get("card");
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [sharing, setSharing] = useState<Card | null>(null);
  // Ошибка в карточке из готового набора Kolo (docs/specs/05-ready-sets.md, «Ошибки в наборах»)
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const reportCard = (card: Card) => {
    if (!collection?.preset || !card.presetCardId) return;
    setReporting({
      preset: collection.preset,
      voice: collection.language,
      cards: [{ id: card.presetCardId, word: card.word, translation: card.translation }],
    });
  };
  useEffect(() => {
    if (!focusCardId || !collection) return;
    const found = collection.cards.some((c) => c.id === focusCardId);
    if (found) {
      // Мгновенно, а не плавно: длинная плавная прокрутка сбивается, когда набор обновляется из базы
      document.getElementById(`card-${focusCardId}`)?.scrollIntoView({ block: "center" });
      setHighlightId(focusCardId);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("card");
        return next;
      },
      { replace: true },
    );
  }, [focusCardId, collection, setSearchParams]);
  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => setHighlightId(null), 2400);
    return () => clearTimeout(timer);
  }, [highlightId]);

  // Где набор сейчас — по силе памяти, как в окне «Учить» и на карточке набора. Раньше здесь было «Выучено» —
  // любое слово с интервалом больше нуля, то есть после одного верного ответа (docs/specs/06-audit-fixes.md, шаг 1)
  const plan = useMemo(() => (collection ? setPlan(collection.cards) : null), [collection]);

  const handleAddCard = (cardData: Omit<Card, "id" | "srsData" | "createdAt">) => {
    if (!collection) return;
    const newCard = createCard(
      cardData.word,
      cardData.translation,
      cardData.explanation,
      cardData.example,
      cardData.partOfSpeech,
    );
    // Окно «Новое слово» остаётся открытым для следующего слова (шаг 3 плана)
    setCollection({ ...collection, cards: [...collection.cards, newCard] });
  };

  // Слова уже разобраны и очищены от дублей в окне импорта (src/utils/importText.ts)
  const handleImportCards = (words: ImportedWord[]) => {
    if (!collection || words.length === 0) return;
    const newCards = words.map((w) => createCard(w.word, w.translation, w.explanation, w.example, w.partOfSpeech));
    setCollection({ ...collection, cards: [...collection.cards, ...newCards] });
    setIsImportModalOpen(false);
    success(plural(getLanguageInfo(language).htmlLang, newCards.length, e.wordsAdded));
  };

  const handleEditCard = (cardId: string, cardData: Omit<Card, "id" | "srsData" | "createdAt">) => {
    if (!collection) return;
    // editCard: своё объяснение — без русского от Kolo (docs/specs/15-words-tab.md, С5б)
    setCollection({ ...collection, cards: collection.cards.map((card) => (card.id === cardId ? editCard(card, cardData) : card)) });
  };

  // Перестановка слов: в базу уходят только места (pos) сдвинутых карточек — src/utils/setChanges.ts, placeCards.
  // На телефоне — после удержания, чтобы листание списка не хватало карточки; с клавиатуры — пробел и стрелки
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!collection || !over || active.id === over.id) return;
    const from = collection.cards.findIndex((c) => c.id === active.id);
    const to = collection.cards.findIndex((c) => c.id === over.id);
    if (from < 0 || to < 0) return;
    setCollection({ ...collection, cards: arrayMove(collection.cards, from, to) });
  };

  const handleDeleteCard = async (cardId: string) => {
    if (!collection) return;
    const isConfirmed = await confirm({
      title: t.delete,
      message: t.words.editCollection.modals.deleteConfirm,
      type: "danger",
    });
    if (isConfirmed) setCollection({ ...collection, cards: collection.cards.filter((card) => card.id !== cardId) });
  };

  const handleRenameCollection = () => {
    if (!collection) return;
    setRenameValue(collection.name);
  };

  // Ref: после Enter поле исчезает, и его blur (если браузер его пошлёт) не должен сохранить второй раз
  const renameRef = useRef(renameValue);
  renameRef.current = renameValue;
  const handleRenameSubmit = () => {
    const name = renameRef.current?.trim();
    renameRef.current = null;
    setRenameValue(null);
    if (collection && name && name !== collection.name) setCollection({ ...collection, name });
  };
  const cancelRename = () => {
    renameRef.current = null;
    setRenameValue(null);
  };

  const handleExport = async () => {
    if (!collection) return;
    setIsExporting(true);
    try {
      // Тот же формат, что у резервной копии в настройках: набор восстанавливается со своей папкой
      const json = buildBackup([collection], allFolders);
      const safeName = collection.name
        .replace(/[^a-zA-Zа-яА-Я0-9]/g, "-")
        .toLowerCase();
      downloadJSON(
        json,
        `kolo-${safeName}-${new Date().toISOString().split("T")[0]}.json`,
      );
      success(t.words.editCollection.exportSuccess);
    } catch {
      error(t.words.editCollection.exportError);
    } finally {
      setIsExporting(false);
    }
  };

  // Курс набора: подписи полей слова и проверка повторов — по его языку и его наборам
  const courseCode = collection ? (collection.courseId ?? courseCodeFromLanguage(collection.language)) : "";
  const courseWords = useMemo<CourseWord[]>(() => {
    if (!collection) return [];
    const sets = allCollections.map((c) => (c.id === collection.id ? collection : c));
    return sets
      .filter((c) => (c.courseId ?? courseCodeFromLanguage(c.language)) === courseCode)
      .flatMap((c) => c.cards.map((card) => ({ word: card.word, translation: card.translation, set: c.name, here: c.id === collection.id })));
  }, [allCollections, collection, courseCode]);

  const cardCount = collection?.cards.length ?? 0;
  // Слова есть — главное действие «Учить», чтобы из редактора не приходилось искать, где начать тренировку.
  // Открывает тот же выбор режима, что и «Учить» на карточке набора: одно слово — одно действие
  const openModes = () => setShowModes(true);
  const actions = (compact: boolean) => (
    <>
      {compact ? (
        <>
          {cardCount > 0 && (
            <IconButton variant="soft" label={e.study} onClick={openModes}>
              <Play size={18} />
            </IconButton>
          )}
          <IconButton variant={cardCount > 0 ? "surface" : "soft"} label={e.addCard} onClick={() => setIsAddModalOpen(true)}>
            <Plus size={18} />
          </IconButton>
          {/* В шапке на телефоне рядом с «назад» места мало: только «Учить» и «Добавить», чтобы название
              не сжималось до пары букв. Импорт, ссылка и экспорт — в начале страницы. Прячем обёрткой:
              класс hidden на самой кнопке её inline-flex не перебивает (src/design/README.md) */}
          <span className="hidden sm:contents">
            <IconButton variant="surface" label={e.import} onClick={() => setIsImportModalOpen(true)}>
              <Upload size={18} />
            </IconButton>
            <IconButton variant="surface" label={t.words.shareSet.action} onClick={() => setShowShareSet(true)} disabled={cardCount === 0}>
              <Share2 size={18} />
            </IconButton>
            <IconButton variant="surface" label={e.export} onClick={handleExport} disabled={isExporting || cardCount === 0}>
              <Download size={18} />
            </IconButton>
          </span>
        </>
      ) : (
        <>
          {cardCount > 0 && (
            <Button iconLeft={<Play size={18} />} onClick={openModes}>
              {e.study}
            </Button>
          )}
          <Button variant={cardCount > 0 ? "secondary" : "primary"} iconLeft={<Plus size={18} />} onClick={() => setIsAddModalOpen(true)}>
            {e.addCard}
          </Button>
          <Button variant="secondary" iconLeft={<Upload size={18} />} onClick={() => setIsImportModalOpen(true)}>
            {e.import}
          </Button>
          <Button variant="secondary" iconLeft={<Share2 size={18} />} disabled={cardCount === 0} onClick={() => setShowShareSet(true)}>
            {t.words.shareSet.action}
          </Button>
          <Button variant="secondary" iconLeft={<Download size={18} />} loading={isExporting} disabled={cardCount === 0} onClick={handleExport}>
            {e.export}
          </Button>
        </>
      )}
    </>
  );

  // Набора нет в памяти (открыли по ссылке, перезагрузили страницу) — форма страницы до ответа базы
  if (loading && !collection) {
    return (
      <Loading label={t.loading} className="mx-auto max-w-3xl pb-24">
        <div className="mb-10 grid gap-5">
          <div className="grid gap-3">
            <Skeleton className="h-10 w-2/3 rounded-xl sm:h-12" />
            <Skeleton className="h-5 w-40" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-11 w-40 rounded-full" />
            <Skeleton className="h-11 w-28 rounded-full" />
          </div>
        </div>
        <Skeleton className="mb-4 h-4 w-24" />
        <div className="grid gap-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} tone="surface" className="h-36 rounded-3xl" />
          ))}
        </div>
      </Loading>
    );
  }

  // Раньше при сбое сети скелетон висел вечно
  if (loadError && !collection) {
    const le = t.words.session.loadError;
    return (
      <UiCard tone="inset" padding="lg" className="mx-auto grid max-w-3xl justify-items-center gap-4 py-14 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-surface text-muted">
          <CloudOff size={26} />
        </span>
        <div className="grid max-w-sm gap-1">
          <Heading size={3}>{le.title}</Heading>
          <Text tone="muted">{le.text}</Text>
        </div>
        <Button iconLeft={<RotateCw size={18} />} onClick={() => setReloadKey((k) => k + 1)}>
          {le.retry}
        </Button>
      </UiCard>
    );
  }

  return (
    <div className="mx-auto max-w-3xl pb-24">
      {/* ── Шапка набора: тает по прокрутке ── */}
      <motion.header className="mb-10 grid gap-5" {...fadeUp(0)}>
        <motion.div style={{ opacity: headerScrollOpacity }} className="grid gap-2">
          <div className="flex items-start gap-1">
            {renameValue !== null ? (
              // Тот же шрифт и место, что у заголовка (Heading display): поле не сдвигает страницу. Курсор — в конец.
              // w-full обязателен: без ширины в процентах textarea держит ширину в 20 знаков этого кегля и на телефоне
              // раздвигала страницу за край экрана
              <AutoTextarea
                autoFocus
                onFocus={(ev) => ev.currentTarget.setSelectionRange(ev.currentTarget.value.length, ev.currentTarget.value.length)}
                value={renameValue}
                onChange={(ev) => setRenameValue(ev.target.value.replace(/\n/g, " "))}
                onKeyDown={nameKeys(handleRenameSubmit, cancelRename)}
                onBlur={blurDecides(() => Boolean(renameRef.current?.trim()), handleRenameSubmit, cancelRename)}
                enterKeyHint="done"
                aria-label={t.words.createModal.nameLabel}
                placeholder={t.words.createModal.namePlaceholder}
                className={cx(
                  "-mx-3 -my-1 w-full min-w-0 flex-1 rounded-2xl px-3 py-1 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-fg outline-none ring-accent transition-[background-color,box-shadow] duration-300 ease-out placeholder:text-hint focus:ring-2 sm:text-5xl",
                  renameShown ? "bg-inset" : "bg-transparent",
                )}
              />
            ) : (
              <Heading size="display">{collection?.name}</Heading>
            )}
            {/* Карандаш на время правки становится галочкой «Сохранить» на том же месте. Она не уводит фокус из
                поля (mousedown): иначе blur сохранил бы раньше нажатия, и нажатие пришлось бы на вернувшийся карандаш */}
            {collection &&
              (renameValue !== null ? (
                <IconButton
                  variant="soft"
                  label={t.save}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={handleRenameSubmit}
                  disabled={!renameValue.trim()}
                  className="ml-3 mt-0.5 shrink-0 sm:mt-2"
                >
                  <Check size={20} />
                </IconButton>
              ) : (
                <IconButton label={e.rename} onClick={handleRenameCollection} className="mt-0.5 shrink-0 sm:mt-2">
                  <Pencil size={20} />
                </IconButton>
              ))}
          </div>
          {collection && (
            <Text tone="muted">{plural(getLanguageInfo(language).htmlLang, cardCount, t.words.collectionCard.words)}</Text>
          )}
          {plan && plan.total > 0 && (
            <div className="grid max-w-sm gap-2">
              <SetPlanBar plan={plan} thin />
              <SetPlanLegend plan={plan} />
            </div>
          )}
        </motion.div>
        <div className="flex flex-wrap gap-2">{actions(false)}</div>
      </motion.header>

      {/* ── Заголовок в шапке: когда большой заголовок ушёл вверх, название и кнопки встают в шапку
          приложения справа от «назад» — шапка одна (docs/specs/15-words-tab.md, 1.2) ── */}
      {collection && (
        <NavHeaderPortal>
          <motion.div
            style={{ opacity: dockedOpacity }}
            // Пока заголовок не ушёл, кнопки в шапке невидимы — и недоступны с клавиатуры и скринридеру.
            // React 18 не знает inert: пустая строка включает атрибут, undefined убирает
            {...({ inert: isDocked ? undefined : "" } as object)}
            className={`mx-auto flex w-full max-w-3xl items-center justify-between gap-3 ${isDocked ? "" : "pointer-events-none"}`}
          >
            <p className="min-w-0 truncate font-display text-lg font-extrabold text-fg">{collection.name}</p>
            <div className="flex shrink-0 gap-1.5">{actions(true)}</div>
          </motion.div>
        </NavHeaderPortal>
      )}

      {/* ── Список слов ── */}
      <motion.section {...fadeUp(0.05)}>
        <h2 className="mb-4 text-sm font-semibold text-fg">{e.wordList}</h2>

        {!collection || collection.cards.length === 0 ? (
          <UiCard tone="inset" padding="lg" className="grid justify-items-center gap-4 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-surface text-accent-ink">
              <Layers size={26} />
            </span>
            <div className="grid max-w-md gap-2">
              <Heading size={3} as="h3">
                {e.noCards}
              </Heading>
              <Text size="sm" tone="muted">
                {e.noCardsDesc}
              </Text>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button iconLeft={<Plus size={18} />} onClick={() => setIsAddModalOpen(true)}>
                {e.addCard}
              </Button>
              <Button variant="secondary" iconLeft={<Upload size={18} />} onClick={() => setIsImportModalOpen(true)}>
                {e.import}
              </Button>
            </div>
          </UiCard>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={collection.cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <div className="grid gap-3">
                {collection.cards.map((card: Card, i: number) => (
                  <SortableWord key={card.id} id={card.id}>
                    {(handle) => (
                      <motion.div {...fadeUp(Math.min(i, 8) * 0.02)}>
                        <CardListItem
                          card={card}
                          highlighted={card.id === highlightId}
                          onSave={(cardData) => handleEditCard(card.id, cardData)}
                          onDelete={() => handleDeleteCard(card.id)}
                          onShare={() => setSharing(card)}
                          onReport={collection.preset && card.presetCardId ? () => reportCard(card) : undefined}
                          courseCode={courseCode}
                          nativeLang={collection.preset?.lang}
                          dragHandle={collection.cards.length > 1 ? handle : undefined}
                        />
                      </motion.div>
                    )}
                  </SortableWord>
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </motion.section>

      <AddCardModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSave={handleAddCard}
        courseCode={courseCode}
        courseWords={courseWords}
      />
      <ImportCardsModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={handleImportCards}
        existing={collection?.cards ?? []}
        lang={courseNameInline(courseCode, getLanguageInfo(language).htmlLang)}
        courseCode={courseCode}
        presetId={collection?.preset?.id}
      />
      <ConfirmDialog {...confirmState} onConfirm={handleConfirm} onCancel={handleCancel} />
      {collection && (
        <ShareCardModal
          card={sharing}
          courseId={courseCode}
          onClose={() => setSharing(null)}
        />
      )}
      {collection && <StudyModeModal collection={collection} open={showModes} onClose={() => setShowModes(false)} />}
      {collection && <ShareSetModal collection={collection} open={showShareSet} onClose={() => setShowShareSet(false)} />}
      <ReportMistakeModal
        target={reporting}
        onClose={() => setReporting(null)}
        onSent={() => {
          setReporting(null);
          success(t.words.ready.report.sent);
        }}
      />
      <Toast
        isOpen={toastState.isOpen}
        message={toastState.message}
        type={toastState.type}
        duration={toastState.duration}
        onClose={hideToast}
      />

      {/* ── Наверх: когда ушли глубоко в список ── */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.8, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 10 }}
            transition={{ duration: 0.2 }}
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label={e.scrollTop}
            title={e.scrollTop}
            className="fixed bottom-6 right-5 z-40 grid h-12 w-12 place-items-center rounded-full bg-fg text-on-inverse shadow-xl transition-opacity hover:opacity-90 sm:right-8"
          >
            <ArrowUp size={20} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
