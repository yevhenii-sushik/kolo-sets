import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Flag, Plus, type LucideIcon } from "lucide-react";
import { Alert, Badge, Button, Card, Heading, IconButton, Loading, Modal, Ring, Segmented, Select, Skeleton, Spinner, Text, cx } from "../../ui";
import { DUR, PILL_SPRING, tween } from "../../design/motion";
import Toast from "../ui/Toast";
import { OrbitScene } from "../scenes/OrbitScene";
import ReportMistakeModal, { type ReportTarget } from "./ReportMistakeModal";
import { topicIcon } from "./topicIcons";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { useToast } from "../../hooks/useToast";
import { getLanguageInfo, type Language } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { addCollection, getCollectionOrder, saveCollectionOrder } from "../../utils/storage";
import {
  PRESET_LEVELS,
  defaultTranslationLanguage,
  levelTranslationLanguages,
  loadCoursePresets,
  translationLanguages,
  type PresetLevel,
  type PresetSet,
} from "../../presets";
import { buildPresetCollection } from "../../presets/build";
import type { Collection } from "../../types";

// Папка уровня — оранжевая, как Kolo (первый цвет палитры папок, FOLDER_COLORS в WordsPage)
const LEVEL_FOLDER_COLOR = "#FF5A1F";

// Языков перевода больше — переключатель не влезет на телефон, тогда нативный список
const SEGMENTED_MAX = 4;

// Вкладка «Наборы Kolo» на «Словах» (docs/specs/14-kolo-sets-tab.md): один уровень за раз — ряд уровней,
// инверсная карточка уровня с «Добавить все», язык перевода и сетка колод. Набор копируется в наборы человека
// и дальше живёт как свой (docs/specs/05-ready-sets.md). Курс уже в шапке «Слов» — здесь его нет
export default function ReadySets({ onCreate }: { onCreate: () => void }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, language } = useI18n();
  const r = t.words.ready;
  const locale = getLanguageInfo(language).htmlLang;
  const wordsCount = (n: number) => plural(locale, n, t.words.collectionCard.words);
  const setsCount = (n: number) => plural(locale, n, t.words.library.setsCount);
  const topicTitle = (topic: string) => (r.topics as Record<string, string>)[topic] ?? topic;
  const folderName = (level: PresetLevel) => r.folder.replace("{level}", level);
  const progressLabel = (added: number, total: number) =>
    r.levelProgress.replace("{added}", String(added)).replace("{total}", String(total));
  const { user } = useAuth();
  const { activeCourse, collections, folders, contentReady, setCollections, createFolder, checkAchievements } = useData();
  const { success, error, toastState, hideToast } = useToast();

  const course = activeCourse?.id;
  const [loaded, setLoaded] = useState<{ course: string; sets: PresetSet[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!course) return;
    let alive = true;
    setFailed(false);
    loadCoursePresets(course)
      .then((sets) => alive && setLoaded({ course, sets }))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [course, attempt]);
  const sets = loaded && loaded.course === course ? loaded.sets : null;

  // Язык перевода выбирается при добавлении; по умолчанию — язык интерфейса (presets/levels.ts)
  const [chosenLang, setChosenLang] = useState<Language | null>(null);
  const langs = course ? translationLanguages(course) : [];
  const lang = chosenLang && langs.includes(chosenLang) ? chosenLang : course ? defaultTranslationLanguage(course, language) : language;

  // Уже добавленные в этот курс: id готового набора → id набора человека
  const added = useMemo(
    () => new Map(collections.flatMap((c) => (c.preset ? [[c.preset.id, c.id] as const] : []))),
    [collections],
  );

  // Уровень без перевода на выбранный язык (норвежский A2–B2 — только на русский, presets/levels.ts) остаётся
  // в ряду уровней: вместо колод он объясняет, на каком языке есть перевод
  const levels = useMemo(
    () =>
      PRESET_LEVELS.map((level) => {
        const levelSets = (sets ?? []).filter((s) => s.level === level);
        const addedCount = levelSets.filter((s) => added.has(s.id)).length;
        return {
          level,
          sets: levelSets,
          added: addedCount,
          words: levelSets.reduce((n, s) => n + s.cards.length, 0),
          available: course ? levelTranslationLanguages(course, level).includes(lang) : false,
        };
      }).filter((l) => l.sets.length > 0),
    [sets, added, course, lang],
  );
  type LevelInfo = (typeof levels)[number];

  // Уровень — в адресе (/words?tab=kolo&level=a2): «Назад» из набора возвращает на него же. Без уровня в адресе —
  // первый, где ещё есть что добавить, то есть тот, на котором человек сейчас
  const asked = searchParams.get("level")?.toUpperCase();
  const current: LevelInfo | undefined =
    levels.find((l) => l.level === asked) ??
    levels.find((l) => l.available && l.added < l.sets.length) ??
    levels.find((l) => l.available) ??
    levels[0];
  const selectLevel = (level: PresetLevel) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set("level", level.toLowerCase());
        return params;
      },
      { replace: true },
    );

  const languageName = (code: Language) => new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? getLanguageInfo(code).label;
  const hiddenLevels = levels.filter((l) => !l.available).map((l) => l.level);
  const hiddenLang = course && current && !current.available ? levelTranslationLanguages(course, current.level)[0] : undefined;

  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<PresetSet | null>(null);
  const previewAdded = preview ? added.get(preview.id) : undefined;
  // Окно ошибки открывается вместо просмотра (два окна разом закрывались бы по Esc вместе),
  // после него человек возвращается к списку слов
  const [report, setReport] = useState<ReportTarget | null>(null);
  const openReport = (set: PresetSet) =>
    setReport({
      preset: { id: set.id, version: set.version, lang },
      voice: activeCourse!.voice,
      cards: set.cards.map((c) => ({ id: c.id, word: c.word, translation: c.translation[lang] ?? c.translation.en ?? "" })),
    });

  const build = (set: PresetSet, now: Date, extra: { offset?: number; folderId?: string } = {}) =>
    buildPresetCollection(set, {
      lang,
      name: topicTitle(set.topic),
      voice: activeCourse!.voice,
      courseId: activeCourse!.id,
      now,
      ...extra,
    });

  const addSet = async (set: PresetSet) => {
    if (!activeCourse || busy) return;
    setBusy(set.id);
    try {
      const col = build(set, new Date());
      await addCollection(col);
      setCollections((prev) => [col, ...prev]);
      success(r.addedToast);
      checkAchievements();
    } catch {
      error(r.error);
    } finally {
      setBusy(null);
    }
  };

  // Наборы приходят из базы в порядке случайных id — порядок тем закрепляем в сохранённом порядке наборов,
  // иначе после перезагрузки темы уровня в папке перемешаются
  const keepOrder = (saved: Collection[]) => {
    if (!user) return;
    const newIds = new Set(saved.map((c) => c.id));
    const current = getCollectionOrder(user.uid);
    const base = current.length > 0 ? current : collections.map((c) => c.id);
    try {
      saveCollectionOrder(user.uid, [...base.filter((id) => !newIds.has(id)), ...newIds]);
    } catch {
      // Хранилище закрыто — порядок просто не запомнится
    }
  };

  // Весь уровень: недостающие темы — в папку уровня, слова идут по порядку тем (createdAt, presets/build.ts)
  const addLevel = async (level: PresetLevel, levelSets: PresetSet[]) => {
    const missing = levelSets.filter((s) => !added.has(s.id));
    if (!activeCourse || busy || missing.length === 0) return;
    setBusy(level);
    try {
      const folder = folderName(level);
      const folderId = folders.find((f) => f.name === folder)?.id ?? (await createFolder(folder, LEVEL_FOLDER_COLOR));
      const now = new Date();
      let offset = 0;
      const built = missing.map((set) => {
        const col = build(set, now, { offset, folderId });
        offset += set.cards.length;
        return col;
      });
      const results = await Promise.allSettled(built.map((col) => addCollection(col)));
      const saved = built.filter((_, i) => results[i].status === "fulfilled");
      if (saved.length > 0) {
        keepOrder(saved);
        setCollections((prev) => [...saved, ...prev]);
        checkAchievements();
      }
      if (saved.length < built.length) error(r.error);
      else success(r.levelToast.replace("{sets}", setsCount(saved.length)).replace("{folder}", folder));
    } catch {
      error(r.error);
    } finally {
      setBusy(null);
    }
  };

  if (!activeCourse) return <Loading label={t.loading} />;

  const loading = !failed && (!sets || !contentReady);

  return (
    <div className="grid gap-5 sm:gap-6">
      {failed ? (
        <Alert>
          <div className="grid justify-items-start gap-3">
            {t.error.text}
            <Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              {t.error.retry}
            </Button>
          </div>
        </Alert>
      ) : loading ? (
        // Форма будущего экрана: ряд уровней, карточка уровня, колоды — страница не прыгнет
        <Loading label={t.loading}>
          <div className="grid gap-5 sm:gap-6">
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-3xl sm:h-24" />
              ))}
            </div>
            <Skeleton className="h-80 rounded-4xl sm:h-64" />
            <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-6 xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-44 rounded-3xl" />
              ))}
            </div>
          </div>
        </Loading>
      ) : !current ? (
        <Card tone="inset" padding="lg" className="grid justify-items-center gap-4 py-10 text-center">
          <OrbitScene kind="empty" className="-my-2 h-36 w-36" />
          <div className="grid max-w-sm gap-2">
            <Heading size={3} as="h2">
              {r.none}
            </Heading>
            <Text size="sm" tone="muted">
              {r.noneText}
            </Text>
          </div>
          <Button iconLeft={<Plus size={18} />} onClick={onCreate}>
            {t.words.addDeck}
          </Button>
        </Card>
      ) : (
        <>
          {levels.length > 1 && (
            <LevelRail levels={levels} value={current.level} onChange={selectLevel} label={r.levelPicker} names={r.levels} progressLabel={progressLabel} />
          )}

          {/* Смена уровня — старый растворяется, новый проявляется с небольшим сдвигом, как вкладки «Слов» */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.level}
              id={`level-panel-${current.level}`}
              role={levels.length > 1 ? "tabpanel" : undefined}
              aria-labelledby={levels.length > 1 ? `level-tab-${current.level}` : undefined}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={tween(DUR.fast)}
              className="grid gap-5 sm:gap-6"
            >
              <LevelHero
                info={current}
                name={r.levels[current.level]}
                meta={`${current.level} · ${setsCount(current.sets.length)} · ${wordsCount(current.words)}`}
                subtitle={r.subtitle}
                caption={r.addedCaption}
                progressLabel={progressLabel(current.added, current.sets.length)}
                action={
                  !current.available ? null : current.added < current.sets.length ? (
                    <div className="grid justify-items-start gap-2.5">
                      <Button
                        size="lg"
                        iconLeft={<Plus size={20} />}
                        loading={busy === current.level}
                        disabled={busy !== null && busy !== current.level}
                        onClick={() => addLevel(current.level, current.sets)}
                      >
                        {r.addLevel}
                      </Button>
                      <Text size="xs" tone="inverse" className="max-w-sm">
                        {r.addLevelHint.replace("{folder}", folderName(current.level))}
                      </Text>
                    </div>
                  ) : (
                    <Badge tone="success" className="px-3 py-1.5 text-sm">
                      <Check size={16} aria-hidden />
                      {r.levelDone}
                    </Badge>
                  )
                }
              />

              {/* Язык перевода — тихой строкой над колодами: он нужен один раз, а не на каждом экране */}
              {langs.length > 1 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span id="preset-lang-label" className="text-sm font-medium text-muted">
                    {r.translations}
                  </span>
                  {langs.length <= SEGMENTED_MAX ? (
                    <Segmented<Language>
                      label={r.translations}
                      value={lang}
                      onChange={setChosenLang}
                      options={langs.map((code) => ({ id: code, label: getLanguageInfo(code).label }))}
                    />
                  ) : (
                    <Select aria-labelledby="preset-lang-label" value={lang} onChange={(e) => setChosenLang(e.target.value as Language)} className="w-56">
                      {langs.map((code) => (
                        <option key={code} value={code}>
                          {getLanguageInfo(code).label}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              )}

              {current.available ? (
                // Колоды одной высоты: 2 колонки на телефоне, 3 на планшете, 4 на широком.
                // pt — место для рубашки, выглядывающей над первым рядом
                <ul className="grid grid-cols-2 gap-x-3 gap-y-5 pt-1.5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-6 xl:grid-cols-4">
                  {current.sets.map((set) => (
                    <PresetDeck
                      key={set.id}
                      icon={topicIcon(set.topic)}
                      title={topicTitle(set.topic)}
                      words={set.cards
                        .slice(0, 5)
                        .map((c) => c.word)
                        .join(" · ")}
                      voice={activeCourse.voice}
                      count={wordsCount(set.cards.length)}
                      added={added.has(set.id)}
                      addedLabel={r.added}
                      addLabel={r.addNamed.replace("{name}", topicTitle(set.topic))}
                      busy={busy === set.id}
                      disabled={busy !== null}
                      onOpen={() => setPreview(set)}
                      onAdd={() => addSet(set)}
                    />
                  ))}
                </ul>
              ) : (
                hiddenLang && (
                  <Card tone="inset" padding="lg" className="grid justify-items-center gap-4 py-10 text-center">
                    <OrbitScene kind="drift" className="-my-2 h-32 w-32" />
                    <Text size="sm" tone="muted" className="max-w-sm">
                      {r.onlyIn
                        .replace("{levels}", new Intl.ListFormat(locale, { type: "conjunction" }).format(hiddenLevels))
                        .replace("{language}", languageName(hiddenLang))}
                    </Text>
                    <Button onClick={() => setChosenLang(hiddenLang)}>{r.showIn.replace("{language}", languageName(hiddenLang))}</Button>
                  </Card>
                )
              )}
            </motion.div>
          </AnimatePresence>
        </>
      )}

      <Modal
        open={preview !== null && report === null}
        onClose={() => setPreview(null)}
        title={preview ? topicTitle(preview.topic) : undefined}
        footer={
          preview &&
          (previewAdded ? (
            <>
              <Button variant="secondary" onClick={() => navigate(`/collection/${previewAdded}/edit`)}>
                {r.openSet}
              </Button>
              <Button onClick={() => navigate(`/learn?set=${previewAdded}`)}>{r.learn}</Button>
            </>
          ) : (
            <Button
              iconLeft={<Plus size={18} />}
              loading={busy === preview.id}
              disabled={busy !== null && busy !== preview.id}
              onClick={() => addSet(preview)}
            >
              {r.add}
            </Button>
          ))
        }
      >
        {preview && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="special">{preview.level}</Badge>
              <Text as="span" size="sm" tone="muted">
                {wordsCount(preview.cards.length)}
              </Text>
              {previewAdded && (
                <Badge tone="success">
                  <Check size={12} aria-hidden />
                  {r.added}
                </Badge>
              )}
            </div>
            {/* Свой скролл у списка: кнопка «Добавить» под ним видна сразу, без прокрутки окна */}
            <ul className="mt-4 max-h-[45dvh] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
              {preview.cards.map((card) => (
                <li key={card.id} className="grid gap-1 px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <span lang={activeCourse.voice} className="font-semibold text-fg">
                      {card.word}
                    </span>
                    <span className="text-sm text-muted">{card.translation[lang] ?? card.translation.en}</span>
                  </div>
                  {card.example && (
                    <p lang={activeCourse.voice} className="text-xs text-faint">
                      {card.example}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {/* Наборы без вычитки: ошибку можно отправить команде прямо отсюда (сообщение — через сервер, нужен вход) */}
            {user && (
              <Button variant="ghost" size="sm" iconLeft={<Flag size={14} />} onClick={() => openReport(preview)} className="mt-2">
                {r.report.action}
              </Button>
            )}
          </>
        )}
      </Modal>
      <ReportMistakeModal
        target={report}
        onClose={() => setReport(null)}
        onSent={() => {
          setReport(null);
          success(r.report.sent);
        }}
      />
      <Toast {...toastState} onClose={hideToast} />
    </div>
  );
}

type LevelSummary = { level: PresetLevel; sets: PresetSet[]; added: number };

// Ряд уровней — вкладки: код уровня, на широком экране название и «1/16», полоска добавленных наборов.
// Подложка выбранного уровня переезжает к новому, как пилюля вкладок; стрелки ← → переключают уровни
function LevelRail({
  levels,
  value,
  onChange,
  label,
  names,
  progressLabel,
}: {
  levels: LevelSummary[];
  value: PresetLevel;
  onChange: (level: PresetLevel) => void;
  label: string;
  names: Record<PresetLevel, string>;
  progressLabel: (added: number, total: number) => string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = levels.findIndex((l) => l.level === value);
    const next = (i + step + levels.length) % levels.length;
    onChange(levels[next].level);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="grid auto-cols-fr grid-flow-col gap-2 sm:gap-3">
      {levels.map((l, i) => {
        const on = l.level === value;
        const total = l.sets.length;
        const done = l.added === total;
        return (
          <button
            key={l.level}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`level-tab-${l.level}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={`level-panel-${l.level}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(l.level)}
            className={cx(
              "relative grid min-w-0 gap-2 rounded-3xl border border-line bg-surface p-3 text-left transition-colors sm:gap-2.5 sm:p-4",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              !on && "hover:bg-inset",
            )}
          >
            {on && <motion.span layoutId="level-rail-pill" transition={PILL_SPRING} aria-hidden className="absolute -inset-px rounded-3xl border border-accent bg-accent-soft" />}
            <span className="relative flex items-baseline justify-between gap-2">
              <span className={cx("font-display text-xl font-extrabold leading-none sm:text-2xl", on ? "text-accent-ink" : "text-fg")}>{l.level}</span>
              <span className="text-xs font-semibold tabular-nums text-faint max-sm:hidden">
                {done ? <Check size={14} aria-hidden className="text-success" /> : `${l.added}/${total}`}
              </span>
            </span>
            <span className="relative truncate text-sm font-medium text-muted max-sm:hidden">{names[l.level]}</span>
            {/* Полоска — сколько наборов уровня уже у человека; скринридеру — словами */}
            <span className="relative block h-1.5 overflow-hidden rounded-full bg-track" role="img" aria-label={progressLabel(l.added, total)}>
              <span
                className={cx("absolute inset-y-0 left-0 rounded-full transition-[width] duration-500", done ? "bg-success" : "bg-accent")}
                style={{ width: `${total ? (l.added / total) * 100 : 0}%` }}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Карточка уровня — инверсная, как главная карточка на «Главной»: что за уровень, одна фраза и «Добавить все».
// Справа — кольцо добавленных наборов в сцене «Орбиты»: launch — новые слова заходят на орбиту, calm — всё на месте.
// На телефоне сцена выглядывает из угла, а кольца нет: прогресс уже на плитке уровня
function LevelHero({
  info,
  name,
  meta,
  subtitle,
  caption,
  progressLabel,
  action,
}: {
  info: LevelSummary;
  name: string;
  meta: string;
  subtitle: string;
  caption: string;
  progressLabel: string;
  action: ReactNode;
}) {
  const total = info.sets.length;
  const done = info.added === total;
  const scene = done ? "calm" : "launch";
  return (
    <Card tone="inverse" padding="lg" className="relative grid gap-6 overflow-hidden sm:grid-cols-[1fr_auto] sm:items-center sm:gap-10">
      <OrbitScene kind={scene} tone="inverse" className="absolute -right-20 -top-20 h-48 w-48 sm:hidden" />
      <div className="relative grid justify-items-start gap-3">
        <span className="rounded-full bg-on-inverse/10 px-3 py-1 text-xs font-semibold text-on-inverse/85 max-sm:mr-20">{meta}</span>
        <Heading size={1} as="h2" tone="inverse" className="break-words hyphens-auto max-sm:pr-8">
          {name}
        </Heading>
        <Text size="sm" tone="inverse" className="max-w-md">
          {subtitle}
        </Text>
        {action && <div className="mt-2">{action}</div>}
      </div>
      <div className="relative grid justify-items-center gap-2 text-center max-sm:hidden">
        <div className="relative grid place-items-center">
          <OrbitScene kind={scene} tone="inverse" halo className="absolute left-1/2 top-1/2 h-68 w-68 -translate-x-1/2 -translate-y-1/2" />
          <Ring value={total ? info.added / total : 0} size={120} stroke={9} track="inverse" tone={done ? "success" : "accent"} label={progressLabel}>
            <span className="font-display text-3xl font-extrabold tabular-nums leading-none text-on-inverse">
              {info.added}
              <span className="text-lg text-on-inverse/50">/{total}</span>
            </span>
          </Ring>
        </div>
        <span className="relative text-sm font-semibold text-on-inverse/75">{caption}</span>
      </div>
    </Card>
  );
}

// Готовый набор — колода, как свои наборы в «Мои наборы» (docs/specs/12-deck-card.md): за картой выглядывает
// рубашка, при наведении она отходит. Вся карта открывает просмотр слов (кнопка в названии растянута на карту),
// «+» в углу лежит поверх неё и добавляет набор сразу, без окна
function PresetDeck({
  icon: Icon,
  title,
  words,
  voice,
  count,
  added,
  addedLabel,
  addLabel,
  busy,
  disabled,
  onOpen,
  onAdd,
}: {
  icon: LucideIcon;
  title: string;
  words: string;
  voice: string;
  count: string;
  added: boolean;
  addedLabel: string;
  addLabel: string;
  busy: boolean;
  disabled: boolean;
  onOpen: () => void;
  onAdd: () => void;
}) {
  return (
    <li className="group relative h-full">
      <div
        aria-hidden
        className="absolute inset-0 -translate-y-1.5 -rotate-1 rounded-3xl border border-line bg-inset transition-transform duration-200 ease-out motion-safe:group-hover:-translate-y-2 motion-safe:group-hover:-rotate-2"
      />
      <div
        className={cx(
          "relative flex h-full min-h-44 flex-col rounded-3xl border bg-surface p-4 shadow-sm transition-colors sm:p-5",
          added ? "border-success/30" : "border-line group-hover:border-accent/30",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-special-soft text-special">
            <Icon size={22} aria-hidden />
          </span>
          {/* Галочка и «+» сменяют друг друга с лёгким масштабом: набор «лёг» в свои */}
          <AnimatePresence mode="wait" initial={false}>
            {added ? (
              <motion.span
                key="added"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={tween(DUR.fast)}
                title={addedLabel}
                className="-mr-1 -mt-1 grid h-9 w-9 place-items-center rounded-full bg-success-soft text-success"
              >
                <Check size={18} aria-hidden />
              </motion.span>
            ) : (
              <motion.span key="add" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={tween(DUR.fast)} className="relative z-10 -mr-1 -mt-1">
                <IconButton size="sm" variant="soft" label={addLabel} disabled={disabled} onClick={onAdd}>
                  {busy ? <Spinner size={16} /> : <Plus size={18} />}
                </IconButton>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <h3 className="mt-4 line-clamp-3 break-words font-display text-base font-extrabold leading-snug text-fg hyphens-auto sm:text-lg">
          {/* Обводка фокуса — внутрь края, как у колоды своих наборов */}
          <button
            type="button"
            onClick={onOpen}
            className="text-left after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
          >
            {title}
            {added && <span className="sr-only"> · {addedLabel}</span>}
          </button>
        </h3>
        {/* Первые слова — что внутри, не открывая */}
        <p lang={voice} className="mt-1 truncate text-xs text-faint">
          {words}
        </p>
        <p className="mt-auto pt-4 text-xs font-semibold text-muted">{count}</p>
      </div>
    </li>
  );
}
