import { useState, useRef, useEffect, useLayoutEffect, ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Folder,
  FolderPlus,
  Languages,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Collection, Folder as FolderType } from "../../types";
import { isDueCard } from "../../utils/storage";
import { setPlan } from "../../perigee/setPlan";
import { SetPlanRing } from "./SetPlanView";
import { useI18n } from "../../contexts/I18nContext";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { Badge, Button, IconButton, cx } from "../../ui";
import { useData } from "../../contexts/DataContext";
import { courseName } from "../../courses/languages";
import CourseFlag from "../courses/CourseFlag";
import StudyModeModal from "./StudyModeModal";

type MenuView = "main" | "folders" | "courses";

interface CollectionCardProps {
  collection: Collection;
  onDelete: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
  folders?: FolderType[];
  onMoveToFolder?: (folderId: string | undefined) => void;
  onNewFolder?: () => void; // «Новая папка» в меню переноса: создать и сразу положить туда этот набор
  onMoveToCourse?: (courseId: string) => void; // пункт «Перенести в курс» — если курсов больше одного
  dragHandle?: ReactNode; // ручка перетаскивания — слева от «Учить» (передаёт сортируемая обёртка)
}

const MENU_ITEM = "flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-medium transition-colors";

export default function CollectionCard({ collection, onDelete, onToggleFavorite, folders = [], onMoveToFolder, onNewFolder, onMoveToCourse, dragHandle }: CollectionCardProps) {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const c = t.words.collectionCard;
  const { courses } = useData();
  const otherCourses = onMoveToCourse ? courses.filter((x) => x.id !== collection.courseId) : [];
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<MenuView>("main");
  // Меню по правой кнопке — в точке нажатия; null — у кнопки «⋯»
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [showModeModal, setShowModeModal] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const pointLayerRef = useRef<HTMLDivElement>(null);
  const pointMenuRef = useRef<HTMLDivElement>(null);

  const closeMenu = () => {
    setIsMenuOpen(false);
    setMenuView("main");
    setMenuAt(null);
  };

  useEffect(() => {
    if (!isMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || pointLayerRef.current?.contains(target)) return;
      closeMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [isMenuOpen]);

  // Правая кнопка (на телефоне Android — долгое нажатие) в любом месте карточки открывает то же меню.
  // Только у карточки в списке: у копии под пальцем при перетаскивании меню нет
  const hasMenu = Boolean(onToggleFavorite || onMoveToFolder);
  const openAtPoint = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasMenu) return;
    e.preventDefault();
    let { clientX: x, clientY: y } = e;
    // Клавиша меню на клавиатуре — без координат: открываем у верхнего края карточки
    if (x === 0 && y === 0) {
      const r = e.currentTarget.getBoundingClientRect();
      x = r.left + 24;
      y = r.top + 24;
    }
    setMenuView("main");
    setMenuAt({ x, y });
    setIsMenuOpen(true);
  };

  // Место меню в точке ставим здесь, до отрисовки (не через style: повторный рендер вернул бы его за край экрана).
  // Меню не выходит за край: у правого края — левее курсора, у нижнего — над ним
  useLayoutEffect(() => {
    const el = pointMenuRef.current;
    if (!menuAt || !el) return;
    const pad = 8;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.max(pad, Math.min(menuAt.x, window.innerWidth - width - pad));
    const top = menuAt.y + height > window.innerHeight - pad ? Math.max(pad, menuAt.y - height) : menuAt.y;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [menuAt, menuView]);

  const total = collection.cards.length;
  const isEmpty = total === 0;
  const dueToday = collection.cards.filter(isDueCard).length;
  const setPath = `/collection/${collection.id}/edit`;
  // Рубашки за лицевой картой: пустой набор — одна карта, до 10 слов — одна рубашка, дальше — две
  const backCards = isEmpty ? 0 : total < 10 ? 1 : 2;
  const locale = getLanguageInfo(language).htmlLang;
  // План набора — кольцом: крепкие, крепнут, учатся. Подпись — сколько слов уже в работе, то есть ровно то,
  // что закрашено на кольце (крепкими слова становятся через месяц — «0 из 23 крепких» неделями стояло бы на нуле)
  const plan = isEmpty ? null : setPlan(collection.cards);
  const ofTotal = c.ofTotal.replace("{x}", String(plan ? plan.total - plan.fresh : 0)).replace("{y}", String(total));
  // Первые слова — сколько влезет в строку (её обрезает truncate)
  const preview = collection.cards
    .slice(0, 6)
    .map((card) => card.word)
    .join(" · ");

  // Пункты меню — одни и те же у «⋯» и по правой кнопке
  const menuBody = menuView === "main" ? (
    <>
      {/* По правой кнопке — ещё «Учить» и «Избранное»: у «⋯» они и так рядом, кнопками на карточке */}
      {menuAt && (
        <>
          {!isEmpty && (
            <button
              type="button"
              onClick={() => {
                setShowModeModal(true);
                closeMenu();
              }}
              className={cx(MENU_ITEM, "text-fg hover:bg-inset")}
            >
              <Play size={16} className="text-muted" /> {c.study}
            </button>
          )}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => {
                onToggleFavorite(collection.id);
                closeMenu();
              }}
              className={cx(MENU_ITEM, "text-fg hover:bg-inset")}
            >
              <Star size={16} className={collection.isFavorite ? "fill-warning text-warning" : "text-muted"} />
              {collection.isFavorite ? c.favoriteRemove : c.favoriteAdd}
            </button>
          )}
          <div className="mx-3 my-1 h-px bg-line" />
        </>
      )}
      <button
        type="button"
        onClick={() => {
          navigate(setPath);
          closeMenu();
        }}
        className={cx(MENU_ITEM, "text-fg hover:bg-inset")}
      >
        <Pencil size={16} className="text-muted" /> {c.edit}
      </button>
      {/* Без папок пункт тоже есть — из него папку можно создать */}
      {onMoveToFolder && (folders.length > 0 || onNewFolder) && (
        <button type="button" onClick={() => setMenuView("folders")} className={cx(MENU_ITEM, "text-fg hover:bg-inset")}>
          <Folder size={16} className="text-muted" />
          <span className="flex-1 text-left">{c.moveTo}</span>
          <ChevronRight size={14} className="text-faint" />
        </button>
      )}
      {otherCourses.length > 0 && (
        <button type="button" onClick={() => setMenuView("courses")} className={cx(MENU_ITEM, "text-fg hover:bg-inset")}>
          <Languages size={16} className="text-muted" />
          <span className="flex-1 text-left">{t.courses.moveTo}</span>
          <ChevronRight size={14} className="text-faint" />
        </button>
      )}
      <div className="mx-3 my-1 h-px bg-line" />
      <button
        type="button"
        onClick={() => {
          onDelete(collection.id);
          closeMenu();
        }}
        className={cx(MENU_ITEM, "text-danger hover:bg-danger-soft")}
      >
        <Trash2 size={16} /> {t.delete}
      </button>
    </>
  ) : menuView === "courses" ? (
    <>
      <button
        type="button"
        onClick={() => setMenuView("main")}
        className={cx(MENU_ITEM, "border-b border-line pb-3 text-muted hover:text-fg")}
      >
        <ChevronLeft size={16} /> {t.courses.moveTo}
      </button>
      {otherCourses.map((course) => (
        <button
          key={course.id}
          type="button"
          onClick={() => {
            onMoveToCourse?.(course.id);
            closeMenu();
          }}
          className={cx(MENU_ITEM, "text-fg hover:bg-inset")}
        >
          <CourseFlag code={course.id} voice={course.voice} size="sm" />
          <span className="flex-1 truncate text-left">{courseName(course.id, getLanguageInfo(language).htmlLang)}</span>
        </button>
      ))}
    </>
  ) : (
    <>
      <button
        type="button"
        onClick={() => setMenuView("main")}
        className={cx(MENU_ITEM, "border-b border-line pb-3 text-muted hover:text-fg")}
      >
        <ChevronLeft size={16} /> {c.moveTo}
      </button>
      {collection.folderId && (
        <button
          type="button"
          onClick={() => {
            onMoveToFolder?.(undefined);
            closeMenu();
          }}
          className={cx(MENU_ITEM, "text-fg hover:bg-inset")}
        >
          <X size={16} className="text-muted" /> {c.noFolder}
        </button>
      )}
      {folders.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => {
            onMoveToFolder?.(f.id);
            closeMenu();
          }}
          className={cx(MENU_ITEM, "text-fg hover:bg-inset")}
        >
          {/* Цвет папки выбирает пользователь — он хранится в данных, не в токенах */}
          <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: f.color }} />
          <span className="flex-1 truncate text-left">{f.name}</span>
          {f.id === collection.folderId && <Check size={15} className="shrink-0 text-accent-ink" />}
        </button>
      ))}
      {onNewFolder && (
        <>
          {(folders.length > 0 || collection.folderId) && <div className="mx-3 my-1 h-px bg-line" />}
          <button
            type="button"
            onClick={() => {
              onNewFolder();
              closeMenu();
            }}
            className={cx(MENU_ITEM, "text-accent-ink hover:bg-inset")}
          >
            <FolderPlus size={16} /> {t.words.library.newFolder}
          </button>
        </>
      )}
    </>
  );

  return (
    <>
      {/* Набор — колода (docs/specs/12-deck-card.md): лицевая карта, а за ней ступенькой выглядывают одна-две
          рубашки, если слов в наборе хватает; дальняя темнее. При наведении рубашки расходятся веером.
          Правая кнопка — по любой части колоды, рубашкам тоже */}
      <div onContextMenu={openAtPoint} className="group relative h-full">
        {backCards >= 2 && (
          <div
            aria-hidden
            className="absolute inset-0 -translate-y-3.5 rotate-2 rounded-4xl border border-line bg-track transition-transform duration-200 ease-out motion-safe:group-hover:-translate-y-4 motion-safe:group-hover:translate-x-1 motion-safe:group-hover:rotate-3"
          />
        )}
        {backCards >= 1 && (
          <div
            aria-hidden
            className="absolute inset-0 -translate-y-1.5 -rotate-1 rounded-4xl border border-line bg-inset transition-transform duration-200 ease-out motion-safe:group-hover:-translate-y-2 motion-safe:group-hover:-translate-x-1 motion-safe:group-hover:-rotate-2"
          />
        )}
        {/* Пока меню у «⋯» открыто, карта не обрезает содержимое — выпадашка вверх не режется по краю.
            Карта открывает набор целиком: ссылка в названии растянута на всю карту (after:inset-0),
            а кнопки лежат поверх неё — они позиционированы и идут в разметке позже (docs/specs/06-audit-fixes.md, Л9) */}
        <div
          className={cx(
            "relative flex h-full min-h-56 flex-col rounded-4xl border bg-surface p-5 shadow-sm transition-colors group-hover:border-accent/30",
            menuAt ? "border-accent/30" : "border-line",
            isMenuOpen && !menuAt ? "overflow-visible" : "overflow-hidden",
          )}
        >
          {/* Язычок сверху — взять колоду и перетащить (в папку или на другое место); его передаёт сортируемая обёртка */}
          {dragHandle}

          {/* Сколько слов и сколько ждут сегодня; справа — избранное и меню. Строка не переносится
              (docs/specs/15-words-tab.md, 1.1): на узкой колоде и в длинных языках («til gjennomgang»,
              «kartoti šiandien») фраза у значка толкала кнопки. Значок — только число, фраза — для скринридера
              и во всплывающей подсказке; если и так тесно, обрезается «23 слова», а не кнопки */}
          <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
            <span className="min-w-0 truncate text-sm text-muted">{plural(locale, total, c.words)}</span>
            {dueToday > 0 && (
              <>
                {/* Под растянутой ссылкой набора подсказка (title) не всплыла бы, а поверх неё значок глушил бы
                    нажатие. Поэтому значок — своя ссылка туда же, поверх (z-10): нажатие открывает набор, при
                    наведении — полная фраза. Для скринридера и клавиатуры её нет — фраза рядом, sr-only */}
                <Link to={setPath} tabIndex={-1} aria-hidden title={`${dueToday} ${c.dueToday}`} className="relative z-10 shrink-0">
                  <Badge tone="accent" className="tabular-nums">
                    <RotateCcw size={12} strokeWidth={2.5} />
                    {dueToday}
                  </Badge>
                </Link>
                <span className="sr-only">
                  {dueToday} {c.dueToday}
                </span>
              </>
            )}
            {/* z-10 — поверх ссылки набора: она растянута на всю карту и идёт в разметке позже этой строки */}
            <div className="relative z-10 -my-1.5 -mr-2 ml-auto flex shrink-0 items-center">
              {onToggleFavorite && (
                <IconButton
                  size="sm"
                  label={collection.isFavorite ? c.favoriteRemove : c.favoriteAdd}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(collection.id);
                  }}
                >
                  <Star size={17} className={collection.isFavorite ? "fill-warning text-warning" : ""} />
                </IconButton>
              )}
              {/* Меню (изменить / в папку / в курс / удалить) — лёгкий значок рядом со звездой. На компьютере
                  то же меню открывает правая кнопка, на Android — долгое нажатие; на iPhone — только этот значок */}
              {hasMenu && (
                <div className="relative" ref={menuRef}>
                  {/* Нажатие мимо открытого меню только закрывает его: без подложки оно открыло бы набор
                      (карта нажимается вся) или соседний. Подложка внутри menuRef — закрывает её click */}
                  {isMenuOpen && !menuAt && <div aria-hidden className="fixed inset-0 z-10" onClick={closeMenu} />}
                  <IconButton
                    size="sm"
                    label={c.actions}
                    aria-expanded={isMenuOpen && !menuAt}
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMenuOpen((v) => !v);
                    }}
                  >
                    <Ellipsis size={18} />
                  </IconButton>
                  <AnimatePresence>
                    {isMenuOpen && !menuAt && (
                      <motion.div
                        key={menuView}
                        initial={{ opacity: 0, scale: 0.96, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: -6 }}
                        transition={{ duration: 0.12 }}
                        className="absolute right-0 top-full z-20 mt-2 w-56 origin-top-right overflow-hidden rounded-2xl border border-line bg-surface py-1.5 shadow-xl"
                      >
                        {menuBody}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>

          <h3 className="mt-4 font-display text-2xl font-extrabold leading-tight text-fg line-clamp-2">
            {/* Обводка фокуса — внутрь края (-outline-offset-2): снаружи её обрезал бы overflow-hidden карты */}
            <Link
              to={setPath}
              className="after:absolute after:inset-0 after:rounded-4xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
            >
              {collection.name}
            </Link>
          </h3>
          {/* Первые слова набора — что внутри колоды, не открывая её */}
          <p dir="auto" className="mt-1.5 truncate text-sm text-faint">
            {isEmpty ? t.words.editCollection.noCards : preview}
          </p>

          {/* Внизу — кольцо плана набора с «x из y в работе» и главное действие: «Учить»,
              у пустого набора — «Добавить слово».
              Узкой колоде (три колонки на 1024 px, две на планшете, длинные языки) не хватает места на всё в строку:
              тогда кнопка переносится на свою строку и встаёт во всю ширину, а подпись не обрезается. Переносом
              управляет flex-wrap, а растёт кнопка, только оставшись одна: рядом с подписью свободное место почти
              целиком забирает подпись (grow-999 против grow у кнопки) */}
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-6">
            {plan && (
              <div className="flex grow-999 items-center gap-3 whitespace-nowrap leading-tight">
                <SetPlanRing plan={plan} label={`${ofTotal} ${c.started}`} />
                <div>
                  <p className="text-sm font-semibold tabular-nums text-fg">{ofTotal}</p>
                  <p className="text-xs text-muted">{c.started}</p>
                </div>
              </div>
            )}
            {isEmpty ? (
              <Button variant="secondary" iconLeft={<Plus size={16} />} onClick={() => navigate(setPath)} className="relative ml-auto">
                {t.words.editCollection.addCard}
              </Button>
            ) : (
              // Мягкая, а не залитая: колод на странице много, а залитая главная кнопка одна — «Создать набор»
              <Button variant="soft" iconLeft={<Play size={16} className="fill-current" />} onClick={() => setShowModeModal(true)} className="relative grow">
                {c.study}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Меню по правой кнопке — поверх всего (в body): карточку не раздвигает и краем сетки не обрезается.
          Подложка ловит нажатие мимо, чтобы оно не открыло набор под меню; правая кнопка мимо — только закрывает */}
      {isMenuOpen &&
        menuAt &&
        createPortal(
          <div ref={pointLayerRef}>
            <div
              aria-hidden
              className="fixed inset-0 z-[140]"
              onClick={closeMenu}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                closeMenu();
              }}
            />
            <motion.div
              ref={pointMenuRef}
              key={menuView}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.12 }}
              // Правая кнопка внутри меню не всплывает к карточке (порталы React передают события по дереву)
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="fixed z-[140] w-56 origin-top-left overflow-hidden rounded-2xl border border-line bg-surface py-1.5 shadow-xl"
            >
              {menuBody}
            </motion.div>
          </div>,
          document.body,
        )}

      <StudyModeModal collection={collection} open={showModeModal} onClose={() => setShowModeModal(false)} />
    </>
  );
}
