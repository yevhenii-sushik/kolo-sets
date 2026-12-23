import { useState, useMemo, useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Plus,
  Sparkles,
  Folder,
  FolderOpen,
  FolderPlus,
  Star,
  ArrowLeft,
  Check,
  Pencil,
  Trash2,
  Search,
  X,
} from "lucide-react";
import { Badge, Button, Card, Heading, IconButton, Loading, Skeleton, Text, cx, useReveal } from "../../ui";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { courseFlag, courseName } from "../../courses/languages";
import { CourseLevelBadge } from "../../components/exams/CourseLevelBadge";
import {
  buildCollection,
  deleteCollection,
  updateCollectionMeta,
  applyCollectionOrder,
  saveCollectionOrder,
  isDueCard,
} from "../../utils/storage";
import { useData } from "../../contexts/DataContext";
import { useAuth } from "../../contexts/AuthContext";
import { useI18n } from "../../contexts/I18nContext";
import { useConfirm } from "../../hooks/useConfirm";
import { useToast } from "../../hooks/useToast";
import { Folder as FolderType, Collection } from "../../types";
import CollectionCard from "../../components/cards/CollectionCard";
import DraftBar from "../../components/ui/DraftBar";
import ConfirmDialog from "../../components/ConfirmDialog";
import Toast from "../../components/ui/Toast";
import WordSearchResults from "../../components/cards/WordSearchResults";
import { OrbitScene } from "../../components/scenes/OrbitScene";
import ReadySets from "../../components/presets/ReadySets";
import { FIND_WORD_EVENT, searchCards } from "../../utils/wordSearch";
import { saveInBackground } from "../../utils/backgroundSave";
import {
  CollisionDetection,
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { hasPresets } from "../../presets";
import { AnimatePresence, motion } from "framer-motion";
import { DUR, PILL_SPRING, tween } from "../../design/motion";
import AutoTextarea, { blurDecides, nameKeys } from "../../components/ui/AutoTextarea";

type WordsTab = "my" | "kolo";

// Подсказка к полю поиска на компьютере: на Mac — ⌘K, иначе Ctrl K
const FIND_SHORTCUT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";

// Цвет папки выбирает пользователь и он хранится в её данных, поэтому это значения, а не токены.
// id — ключ названия цвета для скринридера (folderModal.colors)
const FOLDER_COLORS = [
  { id: "orange", hex: "#FF5A1F" },
  { id: "blue", hex: "#3B82F6" },
  { id: "green", hex: "#22C55E" },
  { id: "purple", hex: "#A855F7" },
  { id: "amber", hex: "#F59E0B" },
  { id: "pink", hex: "#EC4899" },
  { id: "teal", hex: "#14B8A6" },
  { id: "indigo", hex: "#6366F1" },
] as const;
// Новой папке — первый цвет, которого ещё нет у папок курса (начиная с синего), чтобы папки различались
// без выбора: создаётся она прямо в ленте, без окна. Цвет потом меняется в шапке открытой папки (карандаш)
const NEW_FOLDER_ORDER = [...FOLDER_COLORS.slice(1), FOLDER_COLORS[0]].map((c) => c.hex);
const nextFolderColor = (folders: FolderType[]) =>
  NEW_FOLDER_ORDER.find((hex) => !folders.some((f) => f.color === hex)) ?? NEW_FOLDER_ORDER[folders.length % NEW_FOLDER_ORDER.length];

// Новое называют прямо в списке, без окна: черновик набора — карточкой в сетке, папки — плашкой в ленте.
// folderId — где начали: набор создаётся в этой папке, черновик виден только в ней
type Draft = { kind: "set" | "folder"; folderId: string | null; moveId?: string };

// Цель «убрать из папки» — шапка открытой папки
const ROOT_DROP = "root";

// Сначала — цель прямо под пальцем (плитка папки, шапка папки): closestCenter по центрам промахивается
// мимо широкой шапки. Иначе — ближайшая карточка, чтобы поменять порядок
const collisionDetection: CollisionDetection = (args) => {
  const targets = pointerWithin(args).filter((c) => String(c.id).startsWith("folder-") || c.id === ROOT_DROP);
  return targets.length > 0 ? targets : closestCenter(args);
};

// Сетка колод. Три колонки — только с 1280 px: на 1024 рядом с боковым меню колода выходила 232 px, и в верхней
// строке «150 žodžių» обрезалось, а «Учить» уходила на свою строку (docs/specs/15-words-tab.md, 1.1)
const DECK_GRID = "grid grid-cols-1 gap-x-8 gap-y-12 md:grid-cols-2 xl:grid-cols-3";

// Форма списка наборов на время загрузки — те же карты, что у CollectionCard (колода: min-h-56)
const CollectionSkeleton = ({ label }: { label: string }) => (
  <Loading label={label}>
    <div className={DECK_GRID}>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="h-56 rounded-4xl border border-line bg-surface p-5">
          <Skeleton className="mb-5 h-4 w-1/4" />
          <Skeleton className="mb-3 h-7 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  </Loading>
);

// ── Новая папка — плашкой в ленте, той же формы, что FolderChip, с полем для названия ──
function FolderDraftChip({
  inputRef,
  name,
  color,
  onChange,
  onSave,
  onCancel,
}: {
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement>;
  name: string;
  color: string;
  onChange: (name: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const f = t.words.folderModal;
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={tween(DUR.fast)}
      className="flex h-11 w-60 max-w-full shrink-0 items-center gap-2 rounded-full border border-accent bg-surface pl-1.5 pr-4"
    >
      {/* Цвет — тот, что получит папка */}
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ backgroundColor: color + "1F", color }}>
        <FolderPlus size={16} />
      </span>
      <input
        ref={inputRef as React.RefObject<HTMLInputElement>}
        autoFocus
        value={name}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={nameKeys(onSave, onCancel)}
        onBlur={blurDecides(() => name.trim().length > 0, onSave, onCancel)}
        enterKeyHint="done"
        aria-label={f.name}
        placeholder={f.placeholder}
        className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-fg outline-none placeholder:text-hint"
      />
    </motion.div>
  );
}

// ── Новый набор — карточкой в начале сетки, той же раскладки, что у пустой колоды (CollectionCard): число слов,
// название крупно и строка «пока нет слов». Вместо названия — поле того же шрифта, без своей плашки: карта сама
// показывает, что её сейчас называют (оранжевая рамка с ореолом), а длинная подсказка переносится, а не режется ──
function SetDraftCard({
  inputRef,
  name,
  onChange,
  onSave,
  onCancel,
}: {
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement>;
  name: string;
  onChange: (name: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t, language } = useI18n();
  const m = t.words.createModal;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={tween(DUR.base)}
      className="flex h-full min-h-56 flex-col rounded-4xl border border-accent bg-surface p-5 shadow-sm ring-4 ring-accent/10"
    >
      <p className="text-sm text-muted">{plural(getLanguageInfo(language).htmlLang, 0, t.words.collectionCard.words)}</p>
      <AutoTextarea
        inputRef={inputRef as React.RefObject<HTMLTextAreaElement>}
        autoFocus
        value={name}
        onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
        onKeyDown={nameKeys(onSave, onCancel)}
        onBlur={blurDecides(() => name.trim().length > 0, onSave, onCancel)}
        enterKeyHint="done"
        aria-label={m.nameLabel}
        placeholder={m.namePlaceholder}
        className="mt-4 w-full bg-transparent font-display text-2xl font-extrabold leading-tight text-fg caret-accent outline-none placeholder:text-hint"
      />
      <p className="mt-1.5 text-sm text-faint">{t.words.editCollection.noCards}</p>
    </motion.div>
  );
}

// ── Сортируемая колода (dnd-kit): тянуть можно только за язычок у верхнего края ──
function SortableCollectionCard({
  collection,
  onDelete,
  onToggleFavorite,
  folders,
  onMoveToFolder,
  onNewFolder,
  onMoveToCourse,
}: {
  collection: Collection;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  folders: FolderType[];
  onMoveToFolder: (folderId: string | undefined) => void;
  onNewFolder: () => void;
  onMoveToCourse: (courseId: string) => void;
}) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: collection.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
        position: "relative",
        zIndex: isDragging ? 1 : "auto",
      }}
    >
      <CollectionCard
        collection={collection}
        onDelete={onDelete}
        onToggleFavorite={onToggleFavorite}
        folders={folders}
        onMoveToFolder={onMoveToFolder}
        onNewFolder={onNewFolder}
        onMoveToCourse={onMoveToCourse}
        dragHandle={
          // Язычок, как у шторок: полоска по центру верхнего края карты. Взять можно за всю полосу над строкой
          // с числом слов (поверх ссылки набора — z-10); на ощупь заметнее при наведении на колоду
          <span
            {...attributes}
            {...listeners}
            aria-label={t.words.library.drag}
            title={t.words.library.drag}
            className="absolute inset-x-24 top-0 z-10 grid h-5 cursor-grab touch-none place-items-center active:cursor-grabbing"
          >
            <span className="h-1 w-9 rounded-full bg-track transition-colors group-hover:bg-faint/50" />
          </span>
        }
      />
    </div>
  );
}

// ── Плитка папки, как в Finder: открывает папку по своему адресу (работают «Назад» и возврат после
// тренировки), на неё можно перетащить набор. Изменить и удалить — внутри папки, чтобы не задеть случайно ──
// Папка в ленте над наборами: цвет, название и число наборов. Лента — одна строка при любом числе
// папок (на телефоне листается вбок), чтобы папки не отодвигали сами наборы. На папку можно бросить набор
function FolderChip({ folder, count, countLabel }: { folder: FolderType; count: number; countLabel: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `folder-${folder.id}` });

  return (
    <Link
      ref={setNodeRef}
      to={{ search: `?folder=${folder.id}` }}
      state={{ fromRoot: true }}
      aria-label={`${folder.name}, ${countLabel}`}
      className={cx(
        "flex h-11 max-w-60 shrink-0 items-center gap-2 rounded-full border pl-1.5 pr-4 transition-colors focus-visible:outline-2 focus-visible:outline-accent",
        isOver ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-accent/30",
      )}
    >
      {/* Цвет — из данных папки */}
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ backgroundColor: folder.color + "1F", color: folder.color }}>
        {isOver ? <FolderOpen size={16} /> : <Folder size={16} />}
      </span>
      <span className="truncate text-sm font-semibold text-fg">{folder.name}</span>
      <span aria-hidden className="text-sm tabular-nums text-muted">
        {count}
      </span>
    </Link>
  );
}

// Правка папки на месте (без окна): название становится полем того же шрифта, под ним раскрываются цвета,
// а карандаш становится галочкой «Сохранить». Сохранить — ещё Enter или нажатие мимо; отмена — Escape
type FolderEdit = { name: string; color: string };

function FolderHeader({
  folder,
  count,
  dragging,
  edit,
  onEditChange,
  onBack,
  onEdit,
  onDelete,
  onSave,
  onCancel,
}: {
  folder: FolderType;
  count: string;
  dragging: boolean;
  edit: FolderEdit | null;
  onEditChange: (edit: FolderEdit) => void;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const lib = t.words.library;
  const f = t.words.folderModal;
  const { setNodeRef, isOver } = useDroppable({ id: ROOT_DROP });
  // Подложка поля проявляется в следующем кадре после появления поля, а не возникает сразу
  const [fieldShown, setFieldShown] = useState(false);
  const editing = edit !== null;
  useEffect(() => {
    if (!editing) return setFieldShown(false);
    const frame = requestAnimationFrame(() => setFieldShown(true));
    return () => cancelAnimationFrame(frame);
  }, [editing]);
  const color = edit?.color ?? folder.color;
  // Фокус ушёл из поля в цвета (Tab) — правка продолжается; мимо — решает blurDecides
  const onBlur = (e: React.FocusEvent) => {
    if ((e.relatedTarget as HTMLElement | null)?.closest("[data-folder-edit]")) return;
    blurDecides(() => Boolean(edit?.name.trim()), onSave, onCancel)();
  };

  return (
    <div className="mb-8">
      <div
        ref={setNodeRef}
        className={cx(
          "flex items-center gap-3 rounded-2xl outline-offset-4 transition-colors",
          dragging && "outline-2 outline-dashed",
          dragging && (isOver ? "bg-accent-soft outline-accent" : "outline-line"),
        )}
      >
        <IconButton variant="surface" label={lib.back} onClick={onBack}>
          <ArrowLeft size={18} />
        </IconButton>
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors duration-300"
          style={{ backgroundColor: color + "1F", color }}
        >
          <FolderOpen size={20} />
        </span>
        <div className="min-w-0 flex-1">
          {edit ? (
            <input
              data-folder-edit
              autoFocus
              value={edit.name}
              onChange={(e) => onEditChange({ ...edit, name: e.target.value })}
              onKeyDown={nameKeys(onSave, onCancel)}
              onBlur={onBlur}
              enterKeyHint="done"
              aria-label={f.name}
              placeholder={f.placeholder}
              className={cx(
                "-mx-2 mb-1 block w-[calc(100%+1rem)] rounded-xl px-2 text-lg font-semibold leading-7 text-fg outline-none ring-accent transition-[background-color,box-shadow] duration-300 ease-out placeholder:text-hint focus:ring-2",
                fieldShown ? "bg-inset" : "bg-transparent",
              )}
            />
          ) : (
            <h2 className="truncate text-lg font-semibold leading-7 text-fg">{folder.name}</h2>
          )}
          <p className="text-sm text-muted">{dragging ? lib.dropOut : count}</p>
        </div>
        {!dragging && (
          <div className="flex shrink-0 items-center">
            {/* Галочка не уводит фокус из поля (mousedown): иначе blur сохранил бы раньше нажатия, и нажатие
                пришлось бы на вернувшийся карандаш */}
            {edit ? (
              <IconButton variant="soft" label={t.save} onMouseDown={(e) => e.preventDefault()} onClick={onSave} disabled={!edit.name.trim()}>
                <Check size={18} />
              </IconButton>
            ) : (
              <>
                <IconButton label={lib.editFolder} onClick={onEdit}>
                  <Pencil size={18} />
                </IconButton>
                <IconButton label={lib.deleteFolder} onClick={onDelete}>
                  <Trash2 size={18} />
                </IconButton>
              </>
            )}
          </div>
        )}
      </div>

      {/* Цвета раскрываются под названием, с отступом до него (назад 44 + значок 40 + два зазора 12 = 108 px).
          Нажатие на цвет не уводит фокус из поля (mousedown), поэтому правка не заканчивается */}
      <AnimatePresence initial={false}>
        {edit && (
          <motion.div
            key="colors"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={tween(DUR.slow)}
            className="overflow-hidden"
          >
            <div data-folder-edit role="group" aria-label={f.color} className="flex flex-wrap gap-2 pt-4 sm:pl-27">
              {FOLDER_COLORS.map(({ id, hex }) => (
                <button
                  key={id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onEditChange({ ...edit, color: hex })}
                  onBlur={onBlur}
                  aria-label={f.colors[id]}
                  aria-pressed={edit.color === hex}
                  style={{ backgroundColor: hex }}
                  className={cx(
                    "grid h-8 w-8 place-items-center rounded-full transition-transform duration-200 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    edit.color === hex && "ring-2 ring-fg ring-offset-2 ring-offset-bg",
                  )}
                >
                  {edit.color === hex && <Check size={14} className="text-white" strokeWidth={3} />}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// mb-8: рубашки колоды выглядывают над картой на ~20 px, а при наведении расходятся ещё выше (CollectionCard) —
// с mb-3 они ложились на подпись
function SectionLabel({ children, count, icon }: { children: React.ReactNode; count: number; icon?: React.ReactNode }) {
  return (
    <div className="mb-8 flex items-center gap-2">
      {icon}
      <h2 className="text-sm font-semibold text-fg">{children}</h2>
      <Badge>{count}</Badge>
    </div>
  );
}

// Флаг курса на весь круг, как круглый значок: эмодзи крупнее круга, края флага срезаны. У языков без «своей»
// страны — буквы кода, как в CourseFlag
function RoundFlag({ code, voice }: { code: string; voice?: string }) {
  const flag = courseFlag(code, voice);
  return (
    <span
      aria-hidden
      className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-inset leading-none ring-1 ring-line"
    >
      {flag ? (
        <span className="block scale-150 text-6xl">{flag}</span>
      ) : (
        <span className="font-display text-sm font-extrabold uppercase text-muted">{code.slice(0, 2)}</span>
      )}
    </span>
  );
}

// Вкладки командной строки — чипы: у выбранной мягкая оранжевая подложка, она переезжает к новой вкладке, как
// пилюля в Segmented. На телефоне подписи короткие («Мои», «Kolo»): в строке ещё поиск и «+»
function BarTabs<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; short: string; icon?: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const pill = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              "relative flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
              active ? "text-accent-ink" : "text-muted hover:text-fg",
            )}
          >
            {active && <motion.span layoutId={pill} transition={PILL_SPRING} aria-hidden className="absolute inset-0 rounded-full bg-accent-soft" />}
            {o.icon && <span className={cx("relative inline-flex", !active && "text-special")}>{o.icon}</span>}
            {/* Короткие подписи — по ширине самой панели, а не экрана: на планшете рядом с боковым меню
                панель узкая, как на телефоне (docs/specs/15-words-tab.md, 2.3) */}
            <span className="relative @xl:hidden">{o.short}</span>
            <span className="relative @max-xl:hidden">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function WordsPage() {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const lib = t.words.library;
  const htmlLang = getLanguageInfo(language).htmlLang;
  const setsCount = (n: number) => plural(htmlLang, n, lib.setsCount);
  const { user } = useAuth();
  const {
    collections,
    collectionsLoading,
    coursesReady,
    contentReady,
    setCollections,
    saveCollection,
    checkAchievements,
    activeCourse,
    folders,
    createFolder,
    updateFolder,
    deleteFolder,
    moveCollectionToCourse,
  } = useData();
  const location = useLocation();
  const { confirm, confirmState, handleConfirm, handleCancel } = useConfirm();
  const { success, error, toastState, hideToast } = useToast();

  // /words?new=1 — сразу создать набор: из вступления и «Первых шагов» на главной
  const [searchParams, setSearchParams] = useSearchParams();
  const dropParam = useCallback(
    (key: string) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(key);
          return next;
        },
        { replace: true },
      ),
    [setSearchParams],
  );
  // Окно «Изменить папку»; новая папка — черновиком в ленте
  const [folderEdit, setFolderEdit] = useState<FolderEdit | null>(null);
  // Открытая папка — в адресе (/words?folder=id), как в Finder: «Назад» закрывает её,
  // а из тренировки (navigate(-1)) возвращаешься в неё же
  const openFolderId = searchParams.get("folder");
  const openFolder = openFolderId ? folders.find((f) => f.id === openFolderId) : undefined;
  // Папки нет в этом курсе (переключили курс, удалили папку) — к корню, а не пустой экран
  useEffect(() => {
    if (openFolderId && coursesReady && !openFolder) dropParam("folder");
  }, [openFolderId, openFolder, coursesReady, dropParam]);
  // Поиск слова по всем наборам курса. Запрос — и в адресе (/words?q=…): «Назад» из набора
  // возвращает к тем же результатам. Поле держит свой стейт — адрес обновляется следом
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  useEffect(() => {
    const value = query.trim() ? query : "";
    if ((searchParams.get("q") ?? "") === value) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set("q", value);
        else next.delete("q");
        return next;
      },
      { replace: true },
    );
  }, [query, searchParams, setSearchParams]);
  const searchRef = useRef<HTMLInputElement>(null);
  // На телефоне рядом с вкладками поиск свёрнут в значок (docs/specs/05-ready-sets.md, «Где в интерфейсе»).
  // Поле в разметке всегда, на телефоне оно скрыто, пока поиск не открыт
  const [searchOpen, setSearchOpen] = useState(false);
  const focusSearch = useCallback(() => {
    setSearchOpen(true);
    searchRef.current?.focus();
    searchRef.current?.select();
  }, []);
  // Нажатие на значок: поле должно появиться до focus() в том же нажатии — иначе iOS не покажет клавиатуру
  const openSearch = useCallback(() => {
    flushSync(() => setSearchOpen(true));
    searchRef.current?.focus();
  }, []);
  const closeSearch = useCallback(() => {
    setQuery("");
    setSearchOpen(false);
  }, []);
  const searchShown = searchOpen || query.length > 0;

  // Черновик нового набора или папки (см. Draft). Пока он есть, внизу — «Отмена» и «Сохранить»
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftName, setDraftName] = useState("");
  const draftInputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const cancelDraft = useCallback(() => {
    setDraft(null);
    setDraftName("");
  }, []);
  const [orderedCollections, setOrderedCollections] = useState<Collection[]>(
    [],
  );
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
  );

  useEffect(() => {
    if (!user) return;
    setOrderedCollections(applyCollectionOrder(collections, user.uid));
  }, [collections, user]);

  // ── Handlers ────────────────────────────────────────────────────────────────

  // Всё ниже — без ожидания сети (docs/specs/06-audit-fixes.md, шаг 4): экран меняется сразу, запись идёт
  // в фоне. Отказ сервера — общее уведомление (components/SaveErrorToast.tsx); там, где есть откат, экран
  // возвращается как было, а свой тост об успехе прячем — иначе два уведомления друг на друге

  // Набор создаётся «внутри» папки, где начали черновик, — как в Finder: новый файл появляется в текущей
  // директории, а не в корне. Дальше — его страница: там добавляют слова
  const handleCreateCollection = (name: string, folderId: string | null) => {
    if (!activeCourse) return;
    const newCollection = buildCollection(name, activeCourse.voice, activeCourse.id, folderId ?? undefined);
    // Медаль за первый набор сервер считает по базе — проверяем, когда запись дошла
    void saveCollection(newCollection).then((ok) => {
      if (ok) checkAchievements().catch(() => {});
    });
    navigate(`/collection/${newCollection.id}/edit`);
  };

  const handleDeleteCollection = async (id: string) => {
    const target = collections.find((c) => c.id === id);
    if (!target) return;
    const confirmed = await confirm({
      title: `${t.delete}?`,
      message: t.words.collectionCard.confirmDelete,
      type: "danger",
      confirmText: t.delete,
      cancelText: t.cancel,
    });
    if (!confirmed) return;
    setCollections((prev) => prev.filter((c) => c.id !== id));
    success(t.words.toast.deleted.replace("{name}", target.name));
    void saveInBackground(() => deleteCollection(id), {
      key: `set:${id}`,
      onFail: () => {
        setCollections((prev) => [target, ...prev]);
        hideToast();
      },
    });
  };

  const handleToggleFavorite = useCallback(
    (id: string) => {
      const col = collections.find((c) => c.id === id);
      if (!col) return;
      const next = !col.isFavorite;
      // Функциональные апдейты: и оптимистичное обновление, и откат трогают
      // только эту коллекцию — параллельные изменения других не затираются
      setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, isFavorite: next } : c)));
      void saveInBackground(() => updateCollectionMeta(col, { isFavorite: next }), {
        key: `favorite:${id}`,
        onFail: () => setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, isFavorite: col.isFavorite } : c))),
      });
    },
    [collections, setCollections],
  );

  const handleDragStart = ({ active }: DragStartEvent) => {
    setDraggedId(active.id as string);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDraggedId(null);
    if (!over) return;

    // Дропнули на плитку папки — файлим коллекцию в неё (как перетаскивание
    // файла в папку в Finder), а не переупорядочиваем список
    const overId = over.id.toString();
    if (overId.startsWith("folder-")) {
      const folderId = overId.replace("folder-", "");
      handleMoveToFolder(active.id as string, folderId);
      return;
    }
    // Дропнули на шапку открытой папки — достаём набор из неё
    if (overId === ROOT_DROP) {
      handleMoveToFolder(active.id as string, undefined);
      return;
    }

    if (active.id === over.id) return;
    // Перемещаем внутри ПОЛНОГО упорядоченного списка: относительный порядок
    // избранных и папочных коллекций сохраняется, ничего не уезжает наверх
    const oldIdx = orderedCollections.findIndex((c) => c.id === active.id);
    const newIdx = orderedCollections.findIndex((c) => c.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const newOrder = arrayMove(orderedCollections, oldIdx, newIdx);
    setOrderedCollections(newOrder);
    if (user)
      saveCollectionOrder(
        user.uid,
        newOrder.map((c) => c.id),
      );
  };

  // Вернуться к корню: если папку открыли из корня — шагом назад по истории, иначе заменой адреса,
  // чтобы системная «Назад» потом не открыла папку снова
  const closeFolder = () => {
    if ((location.state as { fromRoot?: boolean } | null)?.fromRoot) navigate(-1);
    else dropParam("folder");
  };

  // Правка открытой папки на месте. Пустое название не сохраняем — правка просто закрывается
  const cancelFolderEdit = useCallback(() => setFolderEdit(null), []);
  // Ref, а не состояние: после Enter поле исчезает, и его blur (если браузер его пошлёт) придёт со старым
  // обработчиком — он не должен сохранить второй раз
  const folderEditRef = useRef(folderEdit);
  folderEditRef.current = folderEdit;
  const saveFolderEdit = () => {
    if (!openFolder || !folderEdit || !folderEditRef.current) return;
    folderEditRef.current = null;
    const name = folderEdit.name.trim();
    setFolderEdit(null);
    if (name && (name !== openFolder.name || folderEdit.color !== openFolder.color)) {
      updateFolder(openFolder.id, { name, color: folderEdit.color });
    }
  };

  const saveDraft = async () => {
    const name = draftName.trim();
    // draftRef — как folderEditRef: второй вызов от blur исчезающего поля ничего не создаёт
    if (!draft || !name || !draftRef.current) return;
    draftRef.current = null;
    const target = draft;
    cancelDraft();
    if (target.kind === "set") {
      handleCreateCollection(name, target.folderId);
      return;
    }
    // createFolder сеть не ждёт — id новой папки приходит сразу, и набор из его меню кладём в неё
    const id = await createFolder(name, nextFolderColor(folders));
    if (id && target.moveId) handleMoveToFolder(target.moveId, id, name);
  };

  // Наборы из удалённой папки не пропадают — возвращаются в общий список; об этом и спрашиваем
  const handleDeleteFolder = async (folder: FolderType) => {
    const confirmed = await confirm({
      title: lib.deleteFolderTitle.replace("{name}", folder.name),
      message: lib.deleteFolderText,
      type: "danger",
      confirmText: t.delete,
      cancelText: t.cancel,
    });
    if (!confirmed) return;
    closeFolder();
    deleteFolder(folder.id);
  };

  // folderName — для только что созданной папки: её ещё нет в folders этого рендера
  const handleMoveToFolder = (
    collectionId: string,
    folderId: string | undefined,
    folderName = folders.find((f) => f.id === folderId)?.name,
  ) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col || col.folderId === folderId) return;
    setCollections((prev) => prev.map((c) => (c.id === collectionId ? { ...c, folderId } : c)));
    // Карточка исчезает с экрана — скажем, куда она делась
    success(folderName ? lib.movedTo.replace("{name}", folderName) : lib.movedOut);
    void saveInBackground(() => updateCollectionMeta(col, { folderId }), {
      key: `folder:${collectionId}`,
      onFail: () => {
        setCollections((prev) => prev.map((c) => (c.id === collectionId ? { ...c, folderId: col.folderId } : c)));
        hideToast();
      },
    });
  };

  // Перенос в другой курс откатывает сам moveCollectionToCourse; здесь — только не ждать сети перед тостом
  const handleMoveToCourse = (collectionId: string, courseId: string) => {
    success(t.courses.moved.replace("{name}", courseName(courseId, getLanguageInfo(language).htmlLang)));
    moveCollectionToCourse(collectionId, courseId).catch(() => error(t.courses.moveError));
  };

  // ── Derived state ────────────────────────────────────────────────────────────

  // Избранное — быстрый доступ из корня ко всем наборам со звёздочкой, в том числе лежащим в папках
  const favoriteCollections = useMemo(
    () => orderedCollections.filter((c) => c.isFavorite),
    [orderedCollections],
  );

  const regularCollections = useMemo(
    () => orderedCollections.filter((c) => !c.folderId && !c.isFavorite),
    [orderedCollections],
  );

  const folderCollections = useMemo(
    () => (openFolder ? orderedCollections.filter((c) => c.folderId === openFolder.id) : []),
    [orderedCollections, openFolder],
  );

  // Может стать undefined, если коллекции обновятся посреди перетаскивания —
  // рендерим оверлей только при живой ссылке. Ищем по полному списку — драг
  // может стартовать и из корня, и из открытой папки
  const draggedCollection = draggedId
    ? (orderedCollections.find((c) => c.id === draggedId) ?? null)
    : null;

  // Вкладки «Мои наборы | Наборы Kolo» (docs/specs/05-ready-sets.md) — только у курсов с готовыми наборами.
  // Вкладка — в адресе (/words?tab=kolo): «Назад» из тренировки и из набора возвращает в неё же
  const presetsAvailable = activeCourse ? hasPresets(activeCourse.id) : false;
  const tab: WordsTab = presetsAvailable && searchParams.get("tab") === "kolo" ? "kolo" : "my";
  const showTabs = presetsAvailable && !openFolder;
  const showTab = useCallback(
    (next: WordsTab) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === "kolo") params.set("tab", "kolo");
          else {
            params.delete("tab");
            params.delete("level"); // уровень вкладки Kolo (components/presets/ReadySets.tsx)
          }
          return params;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  // Новый набор или папка — черновиком прямо в списке. Из вкладки Kolo («Создать свой») — сначала «Мои наборы»,
  // поиск закрываем: черновик стоит среди наборов, а не среди найденных слов
  const openDraft = (kind: Draft["kind"], moveId?: string) => {
    const folderId = openFolder?.id ?? null;
    if (draft && draft.kind === kind && draft.folderId === folderId && !moveId) {
      draftInputRef.current?.focus();
      return;
    }
    const start = () => {
      setDraft({ kind, folderId, moveId });
      setDraftName("");
      setQuery("");
      setSearchOpen(false);
    };
    if (tab !== "my") {
      showTab("my");
      start(); // поле само получит фокус, когда вкладка сменится (autoFocus)
      return;
    }
    // Поле должно появиться до focus() в том же нажатии — иначе iOS не покажет клавиатуру
    flushSync(start);
    draftInputRef.current?.focus();
  };
  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    dropParam("new");
    setDraft({ kind: "set", folderId: null });
    setDraftName("");
  }, [searchParams, dropParam]);
  // Сменили курс или вышли из папки — черновик оттуда не переносим
  const draftScope = useRef({ course: activeCourse?.id, folder: openFolderId });
  useEffect(() => {
    const prev = draftScope.current;
    const course = activeCourse?.id ?? prev.course;
    if ((prev.course && course !== prev.course) || openFolderId !== prev.folder) {
      cancelDraft();
      cancelFolderEdit();
    }
    draftScope.current = { course, folder: openFolderId };
  }, [activeCourse?.id, openFolderId, cancelDraft, cancelFolderEdit]);

  // Искать есть в чём — только когда в курсе есть слова; среди наборов Kolo поиска нет
  const reveal = useReveal(!contentReady);
  const canSearch = tab === "my" && contentReady && collections.some((c) => c.cards.length > 0);
  // Слов во всех наборах курса и сколько из них ждёт повторения — строка рядом с названием курса.
  // «Ждёт» — тот же isDueCard, что на главной и в сессии Perigee
  const { wordsTotal, dueTotal } = useMemo(() => {
    let words = 0;
    let due = 0;
    for (const c of collections) {
      words += c.cards.length;
      due += c.cards.filter(isDueCard).length;
    }
    return { wordsTotal: words, dueTotal: due };
  }, [collections]);
  const searching = canSearch && query.trim().length > 0;
  const search = useMemo(() => (searching ? searchCards(collections, query) : null), [searching, collections, query]);
  const wantsFind = Boolean((location.state as { findWord?: boolean } | null)?.findWord);
  useEffect(() => {
    if (wantsFind && canSearch) focusSearch();
  }, [wantsFind, canSearch, focusSearch]);
  // ⌘K, когда «Слова» уже открыты, — событие из шапки; с другой вкладки — переход сюда с findWord.
  // Во вкладке Kolo поля нет: сначала «Мои наборы», фокус — когда поле появится
  const [findPending, setFindPending] = useState(false);
  useEffect(() => {
    const onFind = () => {
      showTab("my");
      setFindPending(true);
    };
    window.addEventListener(FIND_WORD_EVENT, onFind);
    return () => window.removeEventListener(FIND_WORD_EVENT, onFind);
  }, [showTab]);
  useEffect(() => {
    if (!findPending || !canSearch) return;
    focusSearch();
    setFindPending(false);
  }, [findPending, canSearch, focusSearch]);

  // Черновик виден там, где его начали, и только в списке своих наборов
  const draftHere = draft && tab === "my" && !search && contentReady && draft.folderId === (openFolder?.id ?? null) ? draft : null;
  const setDraftCard = draftHere?.kind === "set" && (
    <SetDraftCard inputRef={draftInputRef} name={draftName} onChange={setDraftName} onSave={saveDraft} onCancel={cancelDraft} />
  );
  const folderDraftChip = draftHere?.kind === "folder" && (
    <FolderDraftChip
      inputRef={draftInputRef}
      name={draftName}
      color={nextFolderColor(folders)}
      onChange={setDraftName}
      onSave={saveDraft}
      onCancel={cancelDraft}
    />
  );

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of orderedCollections) if (c.folderId) counts.set(c.folderId, (counts.get(c.folderId) ?? 0) + 1);
    return counts;
  }, [orderedCollections]);

  // Одна и та же карточка в корне и в папке: сортируется, переносится в папку, курс или в новую папку
  const renderCard = (col: Collection) => (
    <SortableCollectionCard
      key={col.id}
      collection={col}
      onDelete={handleDeleteCollection}
      onToggleFavorite={handleToggleFavorite}
      folders={folders}
      onMoveToFolder={(folderId) => handleMoveToFolder(col.id, folderId)}
      onNewFolder={() => openDraft("folder", col.id)}
      onMoveToCourse={(courseId) => handleMoveToCourse(col.id, courseId)}
    />
  );

  const dragOverlay = (
    <DragOverlay dropAnimation={{ duration: 180, easing: "ease" }}>
      {draggedCollection ? (
        // transform-gpu — форсирует композитный слой (translate3d
        // вместо translate), иначе повёрнутые скруглённые углы
        // деки рендерятся с "рваными" артефактами по краям
        <div className="pointer-events-none rotate-1 scale-[1.02] transform-gpu rounded-4xl opacity-95 shadow-2xl">
          <CollectionCard collection={draggedCollection} onDelete={() => {}} onToggleFavorite={() => {}} />
        </div>
      ) : null}
    </DragOverlay>
  );

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* ── Шапка: курс и командная строка (вариант «Командная строка», 2026-12-22). Курс — флаг, название
           и одна строка цифр; всё, что делают со списком, — в одной парящей панели: вкладки, поиск, папка и
           новый набор. На телефоне «Новая папка» — значком у названия, а поиск свёрнут в значок и
           раскрывается на всю панель, пока вкладок не видно ── */}
      {/* @container: подписи в командной строке сжимаются по её ширине — с боковым меню на планшете
          места меньше, чем говорит ширина экрана. grid-cols-1 (minmax(0, 1fr)): колонка не шире страницы, иначе
          поле поиска держало панель по своей ширине и она вылезала за край (docs/specs/15-words-tab.md, 2.3) */}
      <div className="@container mb-8 grid grid-cols-1 gap-4 sm:mb-10 sm:gap-6">
        {/* Шапка повторяет приветствие главной (HomePage): круг 48 px, строка мелким текстом над заголовком и
            заголовок в одну строку — при переходе между вкладками круг и название стоят на месте. Строку цифр
            держим и пока наборы грузятся (min-h-5), иначе заголовок съехал бы вниз, когда они придут */}
        <div className="flex items-center gap-3">
          {activeCourse && <RoundFlag code={activeCourse.id} voice={activeCourse.voice} />}
          {/* Заголовок — курс: на этой странице только его наборы и папки */}
          <div className="min-w-0 flex-1">
            <Text size="sm" tone="muted" className="min-h-5 truncate">
              {!collectionsLoading && collections.length > 0 && (
                <>
                  {setsCount(collections.length)}
                  {wordsTotal > 0 && <span aria-hidden> · </span>}
                  {wordsTotal > 0 && plural(htmlLang, wordsTotal, t.words.collectionCard.words)}
                  {dueTotal > 0 && <span aria-hidden> · </span>}
                  {dueTotal > 0 && (
                    <span className="font-semibold text-accent-ink">{plural(htmlLang, dueTotal, t.words.perigee.due)}</span>
                  )}
                </>
              )}
            </Text>
            {/* Рядом с курсом — уровень, подтверждённый экзаменом (С7.3): «A2 ✓» */}
            <div className="flex min-w-0 items-center gap-3">
              <Heading size={1} className="min-w-0 truncate">
                {activeCourse ? courseName(activeCourse.id, getLanguageInfo(language).htmlLang) : t.words.title}
              </Heading>
              {activeCourse && <CourseLevelBadge course={activeCourse.id} className="px-3 py-1.5 text-sm" />}
            </div>
          </div>
          {tab === "my" && !openFolder && (
            <IconButton variant="surface" label={lib.newFolder} onClick={() => openDraft("folder")} className="sm:hidden">
              <FolderPlus size={18} />
            </IconButton>
          )}
        </div>

        {/* ── Командная строка. Рамка загорается оранжевым, пока в поле поиска фокус ── */}
        <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-1.5 shadow-lg transition-colors has-[input:focus]:border-accent sm:gap-1.5">
          {showTabs && (
            <div className={cx("shrink-0", searchShown && "max-sm:hidden")}>
              <BarTabs<WordsTab>
                label={t.words.tabs.label}
                value={tab}
                onChange={showTab}
                options={[
                  { value: "my", label: t.words.tabs.my, short: t.words.tabs.myShort },
                  { value: "kolo", label: t.words.tabs.kolo, short: t.words.tabs.koloShort, icon: <Sparkles size={16} aria-hidden /> },
                ]}
              />
            </div>
          )}
          {showTabs && canSearch && <span aria-hidden className="mx-2 h-7 w-px shrink-0 bg-line max-sm:hidden" />}

          {/* Найти слово: во всех наборах курса, в том числе в папках. Во вкладке Kolo поле растворяется */}
          <AnimatePresence initial={false}>
            {canSearch && (
              <motion.label
                key="search"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={tween(DUR.fast)}
                className={cx("flex h-11 min-w-0 flex-1 cursor-text items-center gap-2.5 pl-3", showTabs && !searchShown && "max-sm:hidden")}
              >
                <Search size={18} aria-hidden className="shrink-0 text-faint" />
                <input
                  ref={searchRef}
                  type="search"
                  role="searchbox"
                  value={query}
                  onChange={(ev) => setQuery(ev.target.value)}
                  onKeyDown={(ev) => {
                    if (ev.key === "Escape") {
                      if (query) setQuery("");
                      else ev.currentTarget.blur();
                    }
                    // Enter прячет клавиатуру на телефоне — результаты уже на экране
                    if (ev.key === "Enter") ev.currentTarget.blur();
                  }}
                  // Пустое поле сворачивается обратно в значок, когда из него ушли
                  onBlur={() => {
                    if (!query.trim()) setSearchOpen(false);
                  }}
                  placeholder={t.wordSearch.placeholder}
                  aria-label={t.wordSearch.placeholder}
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  // 16px текста — чтобы iOS не увеличивал страницу при фокусе
                  className="h-full min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-hint [&::-webkit-search-cancel-button]:hidden"
                />
                {(query || searchShown) && (
                  <IconButton size="sm" label={t.wordSearch.clear} onClick={closeSearch} className={query ? undefined : "sm:hidden"}>
                    <X size={16} />
                  </IconButton>
                )}
                {!query && (
                  <kbd className="hidden shrink-0 rounded-md border border-line bg-bg px-1.5 py-0.5 text-2xs font-semibold text-faint md:inline">
                    {FIND_SHORTCUT}
                  </kbd>
                )}
              </motion.label>
            )}
          </AnimatePresence>

          {/* Пустое место между вкладками и кнопками: когда поиска нет, а на телефоне — пока он свёрнут */}
          {!canSearch && <span className="flex-1" />}
          {canSearch && showTabs && !searchShown && (
            <>
              <span className="flex-1 sm:hidden" />
              <IconButton label={t.wordSearch.placeholder} onClick={openSearch} className="sm:hidden">
                <Search size={18} />
              </IconButton>
            </>
          )}

          {/* Папки и свои наборы — дело вкладки «Мои наборы»; во вкладке Kolo кнопки только отвлекали бы.
              В узкой панели (телефон, планшет с боковым меню) «Создать набор» — круглая кнопка-значок; имя для скринридера — aria-label.
              При смене вкладки кнопки растворяются, а не пропадают рывком */}
          <AnimatePresence initial={false}>
            {tab === "my" && (
              <motion.div
                key="my-actions"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={tween(DUR.fast)}
                className="flex shrink-0 items-center gap-1.5"
              >
                {!openFolder && (
                  <IconButton label={lib.newFolder} onClick={() => openDraft("folder")} className="max-sm:hidden">
                    <FolderPlus size={18} />
                  </IconButton>
                )}
                <Button
                  aria-label={t.words.addDeck}
                  iconLeft={<Plus size={18} />}
                  onClick={() => openDraft("set")}
                  className="@max-2xl:w-11 @max-2xl:px-0"
                >
                  <span className="@max-2xl:hidden">{t.words.addDeck}</span>
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ── Content ── */}
      {/* Смена вкладки — старая растворяется, новая проявляется с небольшим сдвигом (как вкладки вида в профиле) */}
      <div className="min-h-100">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={tween(DUR.fast)}
          >
            {tab === "kolo" ? (
              <ReadySets onCreate={() => openDraft("set")} />
            ) : !contentReady ? (
              <CollectionSkeleton label={t.loading} />
            ) : search ? (
              <WordSearchResults query={query} results={search.results} total={search.total} />
            ) : (
              <div className={reveal}>
                {collections.length === 0 && folders.length === 0 && !draftHere ? (
                  <Card tone="inset" padding="lg" className="grid justify-items-center gap-4 py-10 text-center">
                    {/* Пустая орбита со спутником-«плюсом»: курс ждёт первых слов (docs/roadmap.md, «Живой Kolo») */}
                    <OrbitScene kind="empty" className="-my-2 h-36 w-36" />
                    <div className="grid max-w-sm gap-2">
                      <Heading size={3} as="h2">
                        {t.words.empty.title}
                      </Heading>
                      <Text size="sm" tone="muted">
                        {t.words.empty.description}
                      </Text>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {presetsAvailable && (
                        <Button iconLeft={<Sparkles size={18} />} onClick={() => showTab("kolo")}>
                          {t.words.empty.ready}
                        </Button>
                      )}
                      <Button
                        variant={presetsAvailable ? "secondary" : "primary"}
                        iconLeft={<Plus size={18} />}
                        onClick={() => openDraft("set")}
                      >
                        {t.words.empty.button}
                      </Button>
                    </div>
                  </Card>
                ) : openFolder ? (
                  /* ── Открытая папка (как в Finder). Шапка — цель «убрать из папки» при перетаскивании ── */
                  <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
                    <FolderHeader
                      folder={openFolder}
                      count={setsCount(folderCollections.length)}
                      dragging={draggedId !== null}
                      edit={folderEdit}
                      onEditChange={setFolderEdit}
                      onBack={closeFolder}
                      onEdit={() => {
                        cancelDraft();
                        setFolderEdit({ name: openFolder.name, color: openFolder.color });
                      }}
                      onDelete={() => handleDeleteFolder(openFolder)}
                      onSave={saveFolderEdit}
                      onCancel={cancelFolderEdit}
                    />
                    {/* Новая папка из меню набора: здесь — только черновик, остальные папки — в корне */}
                    {folderDraftChip && <div className="mb-8 flex">{folderDraftChip}</div>}
                    {folderCollections.length === 0 && !setDraftCard ? (
                      <Card tone="inset" className="grid justify-items-center gap-2 py-8 text-center">
                        <OrbitScene kind="empty" className="h-24 w-24" />
                        <Text size="sm" tone="muted" className="mx-auto max-w-sm">
                          {lib.emptyFolder}
                        </Text>
                      </Card>
                    ) : (
                      <SortableContext items={folderCollections.map((c) => c.id)} strategy={rectSortingStrategy}>
                        <div className={DECK_GRID}>
                          {setDraftCard}
                          {folderCollections.map(renderCard)}
                        </div>
                      </SortableContext>
                    )}
                    {dragOverlay}
                  </DndContext>
                ) : (
                  /* ── Корень: папки, избранное и наборы без папки в одном DndContext —
                       карточку можно перетащить на плитку папки ── */
                  <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
                    {/* Папки — лентой: на телефоне листается вбок до края экрана, на компьютере переносится */}
                    {(folders.length > 0 || folderDraftChip) && (
                      <nav
                        aria-label={lib.folders}
                        className="no-scrollbar -mx-5 mb-8 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
                      >
                        {folders.map((folder) => {
                          const count = folderCounts.get(folder.id) ?? 0;
                          return <FolderChip key={folder.id} folder={folder} count={count} countLabel={setsCount(count)} />;
                        })}
                        {folderDraftChip}
                      </nav>
                    )}

                    {favoriteCollections.length > 0 && (
                      <div className="mb-8">
                        <SectionLabel count={favoriteCollections.length} icon={<Star size={16} className="fill-warning text-warning" />}>
                          {lib.favorites}
                        </SectionLabel>
                        <SortableContext items={favoriteCollections.map((c) => c.id)} strategy={rectSortingStrategy}>
                          <div className={DECK_GRID}>{favoriteCollections.map(renderCard)}</div>
                        </SortableContext>
                      </div>
                    )}

                    {(regularCollections.length > 0 || setDraftCard) && (
                      <div>
                        {/* «Остальные», а не «Все»: здесь нет ни избранных, ни наборов из папок */}
                        {(folders.length > 0 || favoriteCollections.length > 0) && (
                          <SectionLabel count={regularCollections.length}>{lib.all}</SectionLabel>
                        )}
                        <SortableContext items={regularCollections.map((c) => c.id)} strategy={rectSortingStrategy}>
                          <div className={DECK_GRID}>
                            {setDraftCard}
                            {regularCollections.map(renderCard)}
                          </div>
                        </SortableContext>
                      </div>
                    )}
                    {dragOverlay}
                  </DndContext>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <DraftBar open={draftHere !== null} canSave={draftName.trim().length > 0} onCancel={cancelDraft} onSave={saveDraft} />
      <ConfirmDialog
        {...confirmState}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
      <Toast {...toastState} onClose={hideToast} />
    </div>
  );
}
