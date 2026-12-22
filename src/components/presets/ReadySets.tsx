import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Flag, GraduationCap, Lock, Plus, type LucideIcon } from "lucide-react";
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
import { levelProgress, presetProgress, type LevelProgress, type PresetProgress } from "../../presets/progress";
import { SetPlanRing } from "../cards/SetPlanView";
import { ExplanationSwitch, useExplanationView } from "../cards/Explanation";
import type { Collection } from "../../types";
import { levelState, pickedLockedLevel, toPresetLevel, unlocksLevel, type ExamPlan, type LevelState } from "../../exams/levels";
import { useCourseExam } from "../../exams/useCourseExam";
import { useExamTexts } from "../../exams/texts";

// Папка уровня — оранжевая, как Kolo (первый цвет палитры папок, FOLDER_COLORS в WordsPage)
const LEVEL_FOLDER_COLOR = "#FF5A1F";

// Языков перевода больше — переключатель не влезет на телефон, тогда нативный список
const SEGMENTED_MAX = 4;

const lockOf = (state: LevelState | undefined) => (state?.kind === "locked" ? state.exam : null);

// Вкладка «Наборы Kolo» на «Словах» (docs/specs/14-kolo-sets-tab.md): один уровень за раз — ряд уровней,
// инверсная карточка уровня с «Добавить все», язык перевода и сетка колод. Набор копируется в наборы человека
// и дальше живёт как свой (docs/specs/05-ready-sets.md). Курс уже в шапке «Слов» — здесь его нет.
// У курса с экзаменами (норвежский с русским, docs/specs/15-words-tab.md, С7) уровни выше открытого закрыты: вместо
// «Добавить все» и «+» — экзамен, который их открывает. Добавленные раньше наборы закрытого уровня остаются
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
  const setsLabel = (p: LevelProgress) => r.levelProgress.replace("{added}", String(p.added)).replace("{total}", String(p.sets));
  const wordsLabel = (p: LevelProgress) => r.wordsProgress.replace("{started}", String(p.started)).replace("{total}", String(p.words));
  // Доля слов уровня в работе — вниз: 100 % только когда в работе все
  const percent = (p: LevelProgress) =>
    new Intl.NumberFormat(locale, { style: "percent" }).format(p.words ? Math.floor((p.started / p.words) * 100) / 100 : 0);
  const ofTotal = (x: number, y: number) => t.words.collectionCard.ofTotal.replace("{x}", String(x)).replace("{y}", String(y));
  const { user } = useAuth();
  const { activeCourse, collections, folders, contentReady, setCollections, createFolder, checkAchievements } = useData();
  const { success, error, toastState, hideToast } = useToast();
  const exam = useCourseExam();
  const texts = useExamTexts();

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

  // Уже добавленные в этот курс: id готового набора → свой набор и как он учится (presets/progress.ts). Считаем по
  // тем же наборам, что видны в «Моих наборах»: удалённый оттуда набор здесь сразу снова «+»
  const added = useMemo(() => presetProgress(collections), [collections]);

  // Уровень без перевода на выбранный язык (норвежский A2–B2 — только на русский, presets/levels.ts) остаётся
  // в ряду уровней: вместо колод он объясняет, на каком языке есть перевод
  const levels = useMemo(
    () =>
      PRESET_LEVELS.map((level) => {
        const levelSets = (sets ?? []).filter((s) => s.level === level);
        return {
          level,
          sets: levelSets,
          progress: levelProgress(levelSets, added),
          available: course ? levelTranslationLanguages(course, level).includes(lang) : false,
          state: levelState(course, level, exam.confirmed),
        };
      }).filter((l) => l.sets.length > 0),
    [sets, added, course, lang, exam.confirmed],
  );
  type LevelInfo = (typeof levels)[number];

  // Уровень — в адресе (/words?tab=kolo&level=a2): «Назад» из набора возвращает на него же. Без уровня в адресе —
  // уровень, названный при первом входе, пока он закрыт (там его экзамен, С7.5), иначе первый, где ещё есть что
  // добавить, или первый закрытый — то есть тот, на котором человек сейчас, или путь дальше
  const asked = searchParams.get("level")?.toUpperCase();
  const picked = pickedLockedLevel(course, exam.picked, exam.confirmed);
  const current: LevelInfo | undefined =
    levels.find((l) => l.level === asked) ??
    levels.find((l) => l.available && l.level === picked) ??
    levels.find((l) => l.available && (l.state.kind === "locked" || l.progress.added < l.sets.length)) ??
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
  // Уровень, открытый по умолчанию, закрепляем в адресе: иначе после «Добавить все» (или последнего «+») экран
  // перескакивал на следующий уровень, а «Назад» из своего набора возвращал не туда, откуда его открыли
  const currentLevel = current?.level;
  useEffect(() => {
    if (currentLevel && asked !== currentLevel) selectLevel(currentLevel);
  }, [currentLevel, asked]); // eslint-disable-line react-hooks/exhaustive-deps

  const languageName = (code: Language) => new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? getLanguageInfo(code).label;
  const hiddenLevels = levels.filter((l) => !l.available).map((l) => l.level);
  const hiddenLang = course && current && !current.available ? levelTranslationLanguages(course, current.level)[0] : undefined;

  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<PresetSet | null>(null);
  const previewAdded = preview ? added.get(preview.id)?.collectionId : undefined;
  const previewLock = preview && !previewAdded ? lockOf(levels.find((l) => l.level === preview.level)?.state) : null;
  const takeExam = (plan: ExamPlan) => navigate(`/exam/${course}/${plan.level}`);
  // Что даст экзамен открытого уровня: следующий уровень, а у B2 — подтверждение и значок
  const levelOpensHint = (plan: ExamPlan) => {
    const next = unlocksLevel(plan.level);
    return next
      ? texts.ex.opens.replace("{level}", toPresetLevel(next))
      : texts.ex.confirms.replace("{level}", toPresetLevel(plan.level));
  };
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

  // Закрытый уровень сюда не пускает интерфейс; проверка — на случай устаревшего экрана. Сервер наборы не проверяет:
  // это свои данные человека, закрыт только путь добавления (решение 2026-12-22)
  const lockedLevel = (level: PresetLevel) => levels.find((l) => l.level === level)?.state.kind === "locked";

  const addSet = async (set: PresetSet) => {
    if (!activeCourse || busy || lockedLevel(set.level)) return;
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
    if (!activeCourse || busy || missing.length === 0 || lockedLevel(level)) return;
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
            <LevelRail
              levels={levels}
              value={current.level}
              onChange={selectLevel}
              label={r.levelPicker}
              names={r.levels}
              progressLabel={(p) => `${wordsLabel(p)}. ${setsLabel(p)}`}
              percent={percent}
              lockedLabel={texts.ex.locked}
            />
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
                meta={`${current.level} · ${setsCount(current.sets.length)} · ${wordsCount(current.progress.words)}`}
                subtitle={current.state.kind === "locked" ? texts.ex.lockedText : r.subtitle}
                locked={current.state.kind === "locked"}
                passed={current.state.kind === "confirmed" ? texts.ex.passed : undefined}
                caption={r.startedCaption}
                ofWords={r.ofWords.replace("{total}", String(current.progress.words))}
                wordsLabel={wordsLabel(current.progress)}
                setsLabel={setsLabel(current.progress)}
                action={
                  !current.available ? null : current.state.kind === "locked" ? (
                    <ExamUnlock
                      title={texts.unlock(current.state.exam, current.level)}
                      facts={texts.facts(current.state.exam)}
                      take={texts.take(current.state.exam)}
                      retry={exam.retryAt ? texts.retry(exam.retryAt) : null}
                      picked={picked === current.level ? texts.ex.picked.replace("{level}", current.level) : null}
                      onTake={() => current.state.kind === "locked" && takeExam(current.state.exam)}
                    />
                  ) : current.progress.added < current.sets.length ? (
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
                exam={
                  // Открытый, но не подтверждённый уровень: его экзамен открывает следующий (у B2 — значок «B2 ✓»)
                  current.available && current.state.kind === "open" ? (
                    <ExamNext
                      take={texts.take(current.state.exam)}
                      hint={levelOpensHint(current.state.exam)}
                      retry={exam.retryAt ? texts.retry(exam.retryAt) : null}
                      onTake={() => current.state.kind === "open" && takeExam(current.state.exam)}
                    />
                  ) : null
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
                      progress={added.get(set.id)}
                      ofTotal={ofTotal}
                      startedLabel={t.words.collectionCard.started}
                      learnedLabel={r.learned}
                      addLabel={r.addNamed.replace("{name}", topicTitle(set.topic))}
                      locked={current.state.kind === "locked"}
                      lockedLabel={texts.ex.locked}
                      busy={busy === set.id}
                      disabled={busy !== null}
                      onOpen={() => {
                        // Добавленный набор открывается своим: там его слова, учёба и правка. Не добавленный — просмотр
                        const own = added.get(set.id);
                        if (own) navigate(`/collection/${own.collectionId}/edit`);
                        else setPreview(set);
                      }}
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
          (previewLock ? (
            // Закрытый уровень: набор можно посмотреть, а добавить — после экзамена
            <div className="grid w-full gap-3">
              <Text size="sm" tone="muted">
                {texts.ex.addLocked.replace("{exam}", texts.range(previewLock))}
              </Text>
              <Button
                iconLeft={<GraduationCap size={18} />}
                disabled={!!exam.retryAt}
                onClick={() => takeExam(previewLock)}
              >
                {texts.take(previewLock)}
              </Button>
              {exam.retryAt && (
                <Text size="xs" tone="faint">
                  {texts.retry(exam.retryAt)}
                </Text>
              )}
            </div>
          ) : previewAdded ? (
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
            <PreviewWords key={preview.id} set={preview} lang={lang} voice={activeCourse.voice} />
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

type LevelSummary = { level: PresetLevel; sets: PresetSet[]; progress: LevelProgress; state: LevelState };

// Ряд уровней — вкладки: код уровня, на широком экране название и доля слов уровня в работе, под ними полоска того же.
// Прогресс — по учёбе, а не по добавленным наборам (docs/specs/15-words-tab.md, С3): добавить можно всё разом, а
// учится уровень словами. Подложка выбранного уровня переезжает к новому, как пилюля вкладок; стрелки ← → переключают
// Слова в просмотре набора: слово, перевод, объяснение, пример. Объяснение на родном языке (explanationTr, норвежский
// A1–A2) — одним переключателем на весь список (docs/specs/15-words-tab.md, С5б): кнопка у каждого из 25 слов
// забила бы список. Своё состояние у каждого просмотра (key) — другой набор открывается как стоит в настройке
function PreviewWords({ set, lang, voice }: { set: PresetSet; lang: Language; voice: string }) {
  const view = useExplanationView();
  const nativeOf = (card: PresetSet["cards"][number]) => (card.explanationTr as Record<string, string | undefined> | undefined)?.[lang];
  const hasNative = set.cards.some(nativeOf);
  return (
    <>
      {hasNative && (
        <div className="mt-3">
          <ExplanationSwitch view={view} nativeLang={lang} course={set.course} />
        </div>
      )}
      {/* Свой скролл у списка: кнопка «Добавить» под ним видна сразу, без прокрутки окна */}
      <ul className="mt-4 max-h-[45dvh] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
        {set.cards.map((card) => {
          const native = view.showNative ? nativeOf(card) : undefined;
          const explanation = native ?? card.explanation;
          return (
            <li key={card.id} className="grid gap-1 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <span lang={voice} className="font-semibold text-fg">
                  {card.word}
                </span>
                <span className="text-sm text-muted">{card.translation[lang] ?? card.translation.en}</span>
              </div>
              {explanation && (
                <p lang={native ? lang : voice} className="text-xs text-muted">
                  {explanation}
                </p>
              )}
              {card.example && (
                <p lang={voice} className="text-xs text-faint">
                  {card.example}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function LevelRail({
  levels,
  value,
  onChange,
  label,
  names,
  progressLabel,
  percent,
  lockedLabel,
}: {
  levels: LevelSummary[];
  value: PresetLevel;
  onChange: (level: PresetLevel) => void;
  label: string;
  names: Record<PresetLevel, string>;
  progressLabel: (p: LevelProgress) => string;
  percent: (p: LevelProgress) => string;
  lockedLabel: string;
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
        const p = l.progress;
        const done = p.words > 0 && p.started === p.words;
        const locked = l.state.kind === "locked";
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
              <span className={cx("font-display text-xl font-extrabold leading-none sm:text-2xl", on ? "text-accent-ink" : locked ? "text-muted" : "text-fg")}>
                {l.level}
              </span>
              {/* Закрытый уровень — замок на любой ширине: на телефоне это единственный знак, что он закрыт */}
              {locked ? (
                <span className="text-faint">
                  <Lock size={14} aria-hidden />
                  <span className="sr-only">{lockedLabel}</span>
                </span>
              ) : (
                <span className="text-xs font-semibold tabular-nums text-faint max-sm:hidden">
                  {done ? <Check size={14} aria-hidden className="text-success" /> : percent(p)}
                </span>
              )}
            </span>
            <span className="relative truncate text-sm font-medium text-muted max-sm:hidden">{names[l.level]}</span>
            {/* Полоска — сколько слов уровня уже в работе; скринридеру — словами, вместе с добавленными наборами */}
            <span className="relative block h-1.5 overflow-hidden rounded-full bg-track" role="img" aria-label={progressLabel(p)}>
              <span
                className={cx("absolute inset-y-0 left-0 rounded-full transition-[width] duration-500", done ? "bg-success" : "bg-accent")}
                style={{ width: `${p.words ? (p.started / p.words) * 100 : 0}%` }}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Карточка уровня — инверсная, как главная карточка на «Главной»: что за уровень, одна фраза и «Добавить все».
// Справа — кольцо слов уровня в работе в сцене «Орбиты», под ним — сколько наборов добавлено (второй строкой: учёба
// важнее, чем «добавил»). launch — пока есть что добавить, calm — всё на месте. На телефоне сцена выглядывает из
// угла, а вместо кольца — те же две строки под фразой. Закрытый уровень (С7): вместо «Добавить все» — экзамен,
// который его открывает, сцена — дрейф. У открытого уровня под «Добавить все» — тихая кнопка его экзамена (exam),
// у подтверждённого — отметка «Экзамен сдан» рядом с меткой уровня
function LevelHero({
  info,
  name,
  meta,
  subtitle,
  caption,
  ofWords,
  wordsLabel,
  setsLabel,
  action,
  exam,
  locked = false,
  passed,
}: {
  info: LevelSummary;
  name: string;
  meta: string;
  subtitle: string;
  caption: string;
  ofWords: string;
  wordsLabel: string;
  setsLabel: string;
  action: ReactNode;
  exam?: ReactNode;
  locked?: boolean;
  passed?: string;
}) {
  const p = info.progress;
  const scene = locked ? "drift" : p.added === p.sets ? "calm" : "launch";
  const done = p.words > 0 && p.started === p.words;
  return (
    <Card tone="inverse" padding="lg" className="relative grid gap-6 overflow-hidden sm:grid-cols-[1fr_auto] sm:items-center sm:gap-10">
      <OrbitScene kind={scene} tone="inverse" className="absolute -right-20 -top-20 h-48 w-48 sm:hidden" />
      <div className="relative grid justify-items-start gap-3">
        <div className="flex flex-wrap items-center gap-2 max-sm:mr-20">
          <span className="rounded-full bg-on-inverse/10 px-3 py-1 text-xs font-semibold text-on-inverse/85">{meta}</span>
          {passed && (
            <Badge tone="success">
              <Check size={12} aria-hidden />
              {passed}
            </Badge>
          )}
        </div>
        <Heading size={1} as="h2" tone="inverse" className="break-words hyphens-auto max-sm:pr-8">
          {name}
        </Heading>
        <Text size="sm" tone="inverse" className="max-w-md">
          {subtitle}
        </Text>
        <div className="grid gap-0.5 sm:hidden">
          <span className="text-sm font-semibold tabular-nums text-on-inverse">{wordsLabel}</span>
          <span className="text-xs tabular-nums text-on-inverse/75">{setsLabel}</span>
        </div>
        {action && <div className="mt-2">{action}</div>}
        {exam}
      </div>
      <div className="relative grid justify-items-center gap-1 text-center max-sm:hidden">
        <div className="relative mb-1 grid place-items-center">
          <OrbitScene kind={scene} tone="inverse" halo className="absolute left-1/2 top-1/2 h-68 w-68 -translate-x-1/2 -translate-y-1/2" />
          <Ring value={p.words ? p.started / p.words : 0} size={120} stroke={9} track="inverse" tone={done ? "success" : "accent"} label={wordsLabel}>
            <span className="grid justify-items-center gap-1">
              <span className="font-display text-3xl font-extrabold tabular-nums leading-none text-on-inverse">{p.started}</span>
              <span className="text-xs font-semibold tabular-nums leading-none text-on-inverse/60">{ofWords}</span>
            </span>
          </Ring>
        </div>
        <span className="relative text-sm font-semibold text-on-inverse/75">{caption}</span>
        <span className="relative text-xs tabular-nums text-on-inverse/60">{setsLabel}</span>
      </div>
    </Card>
  );
}

// Готовый набор — колода, как свои наборы в «Мои наборы» (docs/specs/12-deck-card.md): за картой выглядывает
// рубашка, при наведении она отходит. Три состояния (docs/specs/15-words-tab.md, С3): не добавлен — «+» в углу,
// он лежит поверх карты и добавляет набор сразу, без окна, а карта открывает просмотр слов; добавлен — внизу кольцо
// плана своего набора и «x из y в работе», как на своей колоде, а карта открывает свой набор; выучен (все слова
// крепкие) — отметка «Выучен». Галочки «добавлен» больше нет: её путали с «выучен»
function PresetDeck({
  icon: Icon,
  title,
  words,
  voice,
  count,
  progress,
  ofTotal,
  startedLabel,
  learnedLabel,
  addLabel,
  locked,
  lockedLabel,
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
  progress: PresetProgress | undefined;
  ofTotal: (x: number, y: number) => string;
  startedLabel: string;
  learnedLabel: string;
  addLabel: string;
  locked: boolean; // уровень закрыт: «+» нет, набор добавляется после экзамена; просмотр слов открыт
  lockedLabel: string;
  busy: boolean;
  disabled: boolean;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const plan = progress?.plan;
  const learned = !!progress?.learned;
  const started = plan ? `${ofTotal(plan.total - plan.fresh, plan.total)} ${startedLabel}` : "";
  const status = learned ? learnedLabel : started || (locked ? lockedLabel : "");
  return (
    <li className="group relative h-full">
      <div
        aria-hidden
        className="absolute inset-0 -translate-y-1.5 -rotate-1 rounded-3xl border border-line bg-inset transition-transform duration-200 ease-out motion-safe:group-hover:-translate-y-2 motion-safe:group-hover:-rotate-2"
      />
      <div
        className={cx(
          "relative flex h-full min-h-44 flex-col rounded-3xl border bg-surface p-4 shadow-sm transition-colors sm:p-5",
          learned ? "border-success/30" : "border-line group-hover:border-accent/30",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-special-soft text-special">
            <Icon size={22} aria-hidden />
          </span>
          {/* «+» исчезает с лёгким масштабом: набор «лёг» в свои, а внизу появилось его кольцо */}
          {!progress && locked && (
            <span className="-mr-1 -mt-1 grid h-9 w-9 place-items-center rounded-full bg-inset text-faint">
              <Lock size={16} aria-hidden />
            </span>
          )}
          <AnimatePresence initial={false}>
            {!progress && !locked && (
              <motion.span
                key="add"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={tween(DUR.fast)}
                className="relative z-10 -mr-1 -mt-1"
              >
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
            {status && <span className="sr-only"> · {status}</span>}
          </button>
        </h3>
        {/* Первые слова — что внутри, не открывая */}
        <p lang={voice} className="mt-1 truncate text-xs text-faint">
          {words}
        </p>
        {plan ? (
          // Как внизу своей колоды: кольцо плана и подпись. Подпись может перенестись на узкой колоде — не обрезаем
          <div aria-hidden className="mt-auto flex items-center gap-2.5 pt-4">
            <SetPlanRing plan={plan} label={status} size={32} stroke={4} />
            <div className="min-w-0 leading-tight">
              {learned ? (
                <p className="flex items-center gap-1 text-sm font-semibold text-success">
                  <Check size={14} aria-hidden />
                  {learnedLabel}
                </p>
              ) : (
                <p className="text-sm font-semibold tabular-nums text-fg">{ofTotal(plan.total - plan.fresh, plan.total)}</p>
              )}
              <p className="text-xs text-muted">{learned ? count : startedLabel}</p>
            </div>
          </div>
        ) : (
          <p className="mt-auto pt-4 text-xs font-semibold text-muted">{count}</p>
        )}
      </div>
    </li>
  );
}

// Закрытый уровень на карточке уровня: что сдать, чтобы его открыть, сколько вопросов и какой порог, кнопка экзамена.
// После провала кнопка ждёт: под ней — когда можно снова (examRetryAt; решает сервер, здесь — подсказка)
function ExamUnlock({
  title,
  facts,
  take,
  retry,
  picked,
  onTake,
}: {
  title: string;
  facts: string;
  take: string;
  retry: string | null;
  picked: string | null;
  onTake: () => void;
}) {
  return (
    <div className="grid max-w-md justify-items-start gap-3">
      <div className="grid gap-1">
        <p className="flex items-start gap-2 font-semibold text-on-inverse">
          <Lock size={18} aria-hidden className="mt-0.5 shrink-0" />
          {title}
        </p>
        <p className="pl-6.5 text-xs tabular-nums text-on-inverse/75">{facts}</p>
      </div>
      <Button size="lg" iconLeft={<GraduationCap size={20} />} disabled={!!retry} onClick={onTake} className="max-w-full">
        <span className="truncate">{take}</span>
      </Button>
      {retry && <p className="text-sm font-semibold text-on-inverse">{retry}</p>}
      {picked && (
        <Text size="xs" tone="inverse">
          {picked}
        </Text>
      )}
    </div>
  );
}

// Экзамен открытого уровня — тихой кнопкой под «Добавить все»: главное здесь — учить, экзамен — когда готов
function ExamNext({ take, hint, retry, onTake }: { take: string; hint: string; retry: string | null; onTake: () => void }) {
  return (
    <div className="mt-1 grid justify-self-stretch justify-items-start gap-1.5 border-t border-on-inverse/10 pt-4">
      <button
        type="button"
        onClick={onTake}
        disabled={!!retry}
        className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-on-inverse/10 px-4 text-sm font-semibold text-on-inverse transition-colors hover:bg-on-inverse/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50"
      >
        <GraduationCap size={16} aria-hidden className="shrink-0" />
        <span className="truncate">{take}</span>
      </button>
      <span className="text-xs text-on-inverse/75">{retry ?? hint}</span>
    </div>
  );
}
