import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Flag, Plus, type LucideIcon } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Heading, Loading, Modal, Select, Skeleton, Text } from "../../ui";
import Toast from "../ui/Toast";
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

// Вкладка «Наборы Kolo» на «Словах»: темы уровней A1/A2 для активного курса. Набор копируется в наборы
// человека и дальше живёт как свой (docs/specs/05-ready-sets.md). Курс уже в шапке «Слов» — здесь его нет
export default function ReadySets({ onCreate }: { onCreate: () => void }) {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const r = t.words.ready;
  const locale = getLanguageInfo(language).htmlLang;
  const wordsCount = (n: number) => plural(locale, n, t.words.collectionCard.words);
  const setsCount = (n: number) => plural(locale, n, t.words.library.setsCount);
  const topicTitle = (topic: string) => (r.topics as Record<string, string>)[topic] ?? topic;
  const folderName = (level: PresetLevel) => r.folder.replace("{level}", level);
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
  const allLevels = useMemo(
    () =>
      PRESET_LEVELS.map((level) => ({ level, sets: (sets ?? []).filter((s) => s.level === level) })).filter((l) => l.sets.length > 0),
    [sets],
  );
  // Уровень без перевода на выбранный язык не показываем (норвежский A2–B2 — только на русский,
  // presets/levels.ts), а под списком предлагаем переключить перевод
  const levels = course ? allLevels.filter((l) => levelTranslationLanguages(course, l.level).includes(lang)) : [];
  const hidden = course ? allLevels.filter((l) => !levelTranslationLanguages(course, l.level).includes(lang)) : [];
  const hiddenLang = course && hidden.length > 0 ? levelTranslationLanguages(course, hidden[0].level)[0] : undefined;
  const languageName = (code: Language) => new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? getLanguageInfo(code).label;
  // Одна главная кнопка на экран — у первого уровня, где ещё есть что добавить
  const primaryLevel = levels.find((l) => l.sets.some((s) => !added.has(s.id)))?.level;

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
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <Text tone="muted" className="max-w-xl">
          {r.subtitle}
        </Text>
        {sets && sets.length > 0 && (
          <Field label={r.translations} htmlFor="preset-lang" className="w-full sm:w-64">
            <Select id="preset-lang" value={lang} onChange={(e) => setChosenLang(e.target.value as Language)}>
              {langs.map((code) => (
                <option key={code} value={code}>
                  {getLanguageInfo(code).label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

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
        <Loading label={t.loading}>
          <div className="grid gap-4">
            <Skeleton className="h-8 w-48 rounded-xl" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-20 rounded-3xl" />
              ))}
            </div>
          </div>
        </Loading>
      ) : levels.length === 0 ? (
        <Card tone="inset" padding="lg" className="grid justify-items-center gap-3 py-10 text-center">
          <Heading size={3} as="h2">
            {r.none}
          </Heading>
          <Text size="sm" tone="muted" className="max-w-sm">
            {r.noneText}
          </Text>
          <Button iconLeft={<Plus size={18} />} onClick={onCreate}>
            {t.words.addDeck}
          </Button>
        </Card>
      ) : (
        levels.map(({ level, sets: levelSets }) => {
          const missing = levelSets.filter((s) => !added.has(s.id)).length;
          const words = levelSets.reduce((n, s) => n + s.cards.length, 0);
          return (
            <section key={level} aria-labelledby={`level-${level}`} className="grid gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="grid gap-1">
                  <Heading size={2} id={`level-${level}`}>
                    {level} · {r.levels[level]}
                  </Heading>
                  <Text size="sm" tone="muted">
                    {setsCount(levelSets.length)} · {wordsCount(words)}
                  </Text>
                </div>
                {missing > 0 ? (
                  <Button
                    variant={level === primaryLevel ? "primary" : "secondary"}
                    iconLeft={<Plus size={18} />}
                    loading={busy === level}
                    disabled={busy !== null && busy !== level}
                    onClick={() => addLevel(level, levelSets)}
                  >
                    {r.addLevel}
                  </Button>
                ) : (
                  <Badge tone="success">
                    <Check size={14} aria-hidden />
                    {r.levelDone}
                  </Badge>
                )}
              </div>
              {missing > 0 && (
                <Text size="sm" tone="faint">
                  {r.addLevelHint.replace("{folder}", folderName(level))}
                </Text>
              )}
              {/* Та же сетка, что у наборов во вкладке «Мои наборы» */}
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {levelSets.map((set) => (
                  <li key={set.id}>
                    <SetTile
                      icon={topicIcon(set.topic)}
                      title={topicTitle(set.topic)}
                      count={wordsCount(set.cards.length)}
                      added={added.has(set.id) ? r.added : null}
                      onOpen={() => setPreview(set)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {!loading && !failed && hiddenLang && (
        <Card tone="inset" padding="lg" className="flex flex-wrap items-center justify-between gap-4">
          <Text size="sm" tone="muted" className="max-w-xl">
            {r.onlyIn
              .replace("{levels}", new Intl.ListFormat(locale, { type: "conjunction" }).format(hidden.map((l) => l.level)))
              .replace("{language}", languageName(hiddenLang))}
          </Text>
          <Button variant="secondary" size="sm" onClick={() => setChosenLang(hiddenLang)}>
            {r.showIn.replace("{language}", languageName(hiddenLang))}
          </Button>
        </Card>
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
            <Text size="sm" tone="muted">
              {preview.level} · {wordsCount(preview.cards.length)}
            </Text>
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

function SetTile({
  icon: Icon,
  title,
  count,
  added,
  onOpen,
}: {
  icon: LucideIcon;
  title: string;
  count: string;
  added: string | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-4 rounded-3xl border border-line bg-surface p-4 text-left transition-colors hover:bg-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-special-soft text-special">
        <Icon size={22} aria-hidden />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-semibold text-fg">{title}</span>
        <span className="text-sm text-muted">{count}</span>
      </span>
      {added ? (
        <Badge tone="success" className="shrink-0">
          <Check size={12} aria-hidden />
          {added}
        </Badge>
      ) : (
        <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
      )}
    </button>
  );
}
