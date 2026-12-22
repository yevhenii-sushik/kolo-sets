import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, GraduationCap } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { Alert, Button, Heading, IconButton, Loading, Logo, Skeleton, Text, cx } from "../../ui";
import LanguagePicker from "../../components/courses/LanguagePicker";
import ConsentText from "../../components/legal/ConsentText";
import { GoalOptions } from "../../components/progress/OrbitGoalModal";
import { OrbitRing } from "../../components/progress/OrbitRing";
import { topicIcon } from "../../components/presets/topicIcons";
import { courseName } from "../../courses/languages";
import { getLanguageInfo, type Language } from "../../locales/languages";
import { PRESET_LEVELS, defaultTranslationLanguage, firstMissingPreset, hasPresets, loadPreset, type PresetLevel, type PresetSet } from "../../presets";
import { buildPresetCollection } from "../../presets/build";
import { finishOnboarding } from "../../utils/firstRun";
import { plural } from "../../utils/plural";
import { DEFAULT_GOAL } from "../../../server/core/orbit";
import { EXAM_COURSES } from "../../../server/core/exam";
import { hasExams, levelState, toExamLevel, type ExamPlan } from "../../exams/levels";
import { useExamTexts } from "../../exams/texts";

// Пошаговый первый вход (решение пользователя 2026-11-28, как у Duolingo): один вопрос на экран — язык →
// сколько дней в неделю → «твой первый урок» → урок. Один путь для всех новичков: и для пробы, и для тех, кто
// зарегистрировался. Пробный аккаунт создаётся только на последнем шаге, под кнопкой «Начать урок» — там и строка
// согласия (на лендинге её больше нет). Цель недели выбирается здесь, а не окном после урока.
// У норвежского на русском между языком и целью — «Твой уровень» (docs/specs/15-words-tab.md, С7.5): уровень
// выше A1 не открывается выбором, а подсказывает экзамен — сдать сразу или позже с карточки уровня
type Step = "language" | "level" | "goal" | "lesson";
const STEPS: readonly Step[] = ["language", "goal", "lesson"];
const LEVEL_STEPS: readonly Step[] = ["language", "level", "goal", "lesson"];

// «С нуля» и A1 — одно и то же для доступа (A1 открыт всем), разница только в подписи
type Picked = "zero" | PresetLevel;

// Шаг уровня — только у курса с экзаменами и переводом, на котором они идут: норвежский с русским
const withLevelStep = (code: string, ui: Language) => hasExams(code) && defaultTranslationLanguage(code, ui) === EXAM_COURSES[code].translation;

// Экзамен, который откроет выбранный уровень (для новичка ничего не подтверждено); null — экзамен не нужен
const examFor = (code: string, level: Picked): ExamPlan | null => {
  if (level === "zero") return null;
  const state = levelState(code, level, null);
  return state.kind === "locked" ? state.exam : null;
};

const firstPreset = (code: string, ui: Language) => {
  const first = firstMissingPreset(code, new Set(), defaultTranslationLanguage(code, ui));
  return first ? loadPreset(first.id) : Promise.resolve(null);
};

export default function StartPage() {
  const { t, language } = useI18n();
  const f = t.courses.flow;
  const g = t.orbit.goal;
  const locale = getLanguageInfo(language).htmlLang;
  const navigate = useNavigate();
  const { user, startTrial } = useAuth();
  const { courses, coursesReady, addCourse, saveCollection, setWeeklyGoal } = useData();

  const exam = useExamTexts();
  const [step, setStep] = useState<Step>("language");
  const [pick, setPick] = useState<{ code: string; voice: string } | null>(null);
  const [level, setLevel] = useState<Picked>("zero");
  // Последний шаг: «Сдать экзамен сейчас» ведёт на экзамен, а не в первый урок
  const [examNow, setExamNow] = useState(false);
  const [goal, setGoal] = useState(DEFAULT_GOAL);
  const [preset, setPreset] = useState<PresetSet | null>(null);
  const [launching, setLaunching] = useState(false);
  const [failed, setFailed] = useState(false);
  const ran = useRef(false);

  const withPresets = !!pick && hasPresets(pick.code);
  const levelStep = !!pick && withLevelStep(pick.code, language);
  const steps = levelStep ? LEVEL_STEPS : STEPS;
  const plan = pick && levelStep ? examFor(pick.code, level) : null;

  // Первая тема грузится, пока человек выбирает ритм недели
  useEffect(() => {
    if (!pick || !hasPresets(pick.code)) return setPreset(null);
    let alive = true;
    firstPreset(pick.code, language).then((set) => alive && setPreset(set), () => alive && setPreset(null));
    return () => {
      alive = false;
    };
  }, [pick, language]);

  // Запуск: курс, цель недели, первый набор и урок. У пробы — когда аккаунт создан и его данные загрузились
  useEffect(() => {
    if (!launching || !user || !coursesReady || !pick || ran.current) return;
    ran.current = true;
    void (async () => {
      try {
        // Уровень выше A1 запоминается в курсе: карточка уровня в «Наборах Kolo» подскажет его экзамен
        await addCourse(pick.code, pick.voice, plan ? toExamLevel(level as PresetLevel) : undefined);
        // Цель — в фоне: урок ждать её не должен
        setWeeklyGoal(goal).catch(() => {});
        finishOnboarding();
        if (plan && examNow) {
          // Под экзаменом — вкладка «Наборы Kolo» на выбранном уровне: «Закрыть» и итог экзамена ведут туда
          navigate(`/words?tab=kolo&level=${toExamLevel(level as PresetLevel)}`, { replace: true });
          navigate(`/exam/${pick.code}/${plan.level}`);
          return;
        }
        const set = hasPresets(pick.code) ? (preset ?? (await firstPreset(pick.code, language))) : null;
        if (!set) {
          // Готовых наборов нет — главная со сценарием «Первый набор» из «Первых шагов»
          navigate("/?guide=set", { replace: true });
          return;
        }
        const collection = buildPresetCollection(set, {
          lang: defaultTranslationLanguage(pick.code, language),
          name: (t.words.ready.topics as Record<string, string>)[set.topic] ?? set.topic,
          voice: pick.voice,
          courseId: pick.code,
          now: new Date(),
        });
        // Набор сразу в памяти, запись — в фоне. Медаль «Первый набор» отдельно не спрашиваем: её выдаст первая
        // тренировка вместе с остальными — одним окном «Первые награды», а не баннером посреди урока
        void saveCollection(collection);
        // Главная — под уроком: «Выйти» из сессии возвращает на неё
        navigate("/", { replace: true });
        navigate(`/learn?set=${collection.id}`);
      } catch {
        ran.current = false;
        setLaunching(false);
        setFailed(true);
      }
    })();
  }, [launching, user, coursesReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = async (toExam = false) => {
    setFailed(false);
    setExamNow(toExam);
    setLaunching(true);
    if (user) return;
    try {
      await startTrial();
    } catch (err) {
      console.error("Trial start failed", err);
      setLaunching(false);
      setFailed(true);
    }
  };

  // Вошедший — ждём его курсы; курс уже есть — первый вход пройден
  if (!launching && user && !coursesReady) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loading label={t.loading} />
      </div>
    );
  }
  if (!launching && user && courses.length > 0) return <Navigate to="/" replace />;

  const index = steps.indexOf(step);
  const back =
    step === "level"
      ? () => setStep("language")
      : step === "goal"
        ? () => setStep(levelStep ? "level" : "language")
        : step === "lesson"
          ? () => setStep("goal")
          : null;
  const TopicIcon = preset ? topicIcon(preset.topic) : null;
  const topicName = preset ? ((t.words.ready.topics as Record<string, string>)[preset.topic] ?? preset.topic) : "";

  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
        {back ? (
          <IconButton label={t.back} onClick={back} disabled={launching}>
            <ArrowLeft size={20} />
          </IconButton>
        ) : (
          <Logo />
        )}
        {/* Шаги — полосой, как у Duolingo: видно, что вопросов немного */}
        <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1} aria-label={f.progress.replace("{n}", String(index + 1)).replace("{total}", String(steps.length))}>
          {steps.map((s, i) => (
            <span key={s} className={cx("h-2 flex-1 rounded-full transition-colors", i <= index ? "bg-accent" : "bg-track")} />
          ))}
        </div>
      </header>

      {step === "language" && (
        <main className="mx-auto grid max-w-3xl gap-8 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
          <div className="grid gap-2">
            <Heading size={1}>{t.courses.pickTitle}</Heading>
            <Text tone="muted">{t.courses.pickSubtitle}</Text>
          </div>
          <LanguagePicker
            existing={[]}
            submitLabel={t.next}
            onPick={async (code, voice) => {
              setPick({ code, voice });
              setLevel("zero");
              setStep(withLevelStep(code, language) ? "level" : "goal");
            }}
          />
        </main>
      )}

      {step === "level" && pick && (
        <main className="mx-auto grid max-w-md gap-6 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
          <div className="grid gap-3">
            <Heading size={1}>{f.levelTitle}</Heading>
            <Text tone="muted">{f.levelText}</Text>
          </div>
          <div role="radiogroup" aria-label={f.levelTitle} className="grid gap-2">
            {(["zero", ...PRESET_LEVELS] as Picked[]).map((option) => {
              const selected = option === level;
              const needs = examFor(pick.code, option);
              const hint =
                option === "zero"
                  ? f.levelZeroHint
                  : !needs
                    ? f.levelSome
                    : (needs.levels.length > 1 ? f.levelOpensByCombined : f.levelOpensBy).replace("{exam}", exam.range(needs));
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setLevel(option)}
                  className={cx(
                    "flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors",
                    selected ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-inset",
                  )}
                >
                  <span
                    className={cx(
                      "grid h-10 w-10 shrink-0 place-items-center rounded-xl font-display text-base font-extrabold",
                      selected ? "bg-accent text-on-accent" : "bg-inset text-muted",
                    )}
                  >
                    {option === "zero" ? "0" : option}
                  </span>
                  <span className="grid min-w-0">
                    <span className="font-semibold text-fg">{option === "zero" ? f.levelZero : t.words.ready.levels[option]}</span>
                    <span className="text-sm text-muted">{hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <Button size="lg" fullWidth iconRight={<ArrowRight size={18} />} onClick={() => setStep("goal")}>
            {t.next}
          </Button>
        </main>
      )}

      {step === "goal" && (
        <main className="mx-auto grid max-w-md gap-6 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
          <div className="grid gap-3">
            <Heading size={1}>{f.goalTitle}</Heading>
            <div className="flex items-center gap-4 rounded-2xl bg-inset p-3">
              <OrbitRing goal={3} done={2} closed={false} size={56} />
              <p className="text-sm leading-snug text-fg">{g.ringCaption}</p>
            </div>
            <Text size="sm" tone="muted">
              {g.introNew}
            </Text>
          </div>
          <GoalOptions value={goal} onChange={setGoal} />
          <Text size="sm" tone="faint">
            {f.goalHint}
          </Text>
          <Button size="lg" fullWidth iconRight={<ArrowRight size={18} />} onClick={() => setStep("lesson")}>
            {t.next}
          </Button>
        </main>
      )}

      {step === "lesson" && pick && (
        <main className="mx-auto grid max-w-md gap-6 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
          {plan ? (
            // Выбран уровень выше A1: экзамен сейчас или позже. «Позже» — обычный первый урок A1
            <>
              <Heading size={1}>{f.examTitle}</Heading>
              <div className="flex items-center gap-4 rounded-3xl border border-line bg-surface p-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
                  <GraduationCap size={22} aria-hidden />
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-semibold text-fg">{exam.title(plan)}</span>
                  <span className="text-sm text-muted">{exam.facts(plan)}</span>
                </span>
              </div>
              <Text tone="muted">
                {exam.ex.opens.replace("{level}", level as PresetLevel)} {f.examText.replace("{tab}", t.words.tabs.kolo)}
              </Text>
            </>
          ) : withPresets ? (
            <>
              <Heading size={1}>{f.lessonTitle}</Heading>
              {preset && TopicIcon ? (
                <div className="flex items-center gap-4 rounded-3xl border border-line bg-surface p-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-special-soft text-special">
                    <TopicIcon size={22} aria-hidden />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="font-semibold text-fg">{topicName}</span>
                    <span className="text-sm text-muted">
                      {courseName(pick.code, locale)} · {preset.level} · {plural(locale, preset.cards.length, t.words.collectionCard.words)}
                    </span>
                  </span>
                </div>
              ) : (
                <Skeleton className="h-20 rounded-3xl" />
              )}
              <ol className="grid gap-3">
                {f.lessonSteps.map((line, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent-ink">{i + 1}</span>
                    <span className="pt-0.5 text-fg">{line}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <Heading size={1}>{f.ownTitle}</Heading>
              <Text tone="muted">{f.ownText}</Text>
              <ul className="grid gap-2">
                {f.ownSteps.map((line, i) => (
                  <li key={i} className="flex items-start gap-2 text-fg">
                    <Check size={18} className="mt-0.5 shrink-0 text-success" />
                    {line}
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="grid gap-3">
            {plan ? (
              <>
                <Button size="lg" fullWidth iconRight={<ArrowRight size={18} />} loading={launching && examNow} disabled={launching} onClick={() => begin(true)}>
                  {f.examNow}
                </Button>
                <Button size="lg" variant="secondary" fullWidth loading={launching && !examNow} disabled={launching} onClick={() => begin(false)}>
                  {f.examLater}
                </Button>
              </>
            ) : (
              <Button size="lg" fullWidth iconRight={<ArrowRight size={18} />} loading={launching} onClick={() => begin()}>
                {withPresets ? f.lessonStart : f.ownStart}
              </Button>
            )}
            {/* Пробный аккаунт создаётся этой кнопкой — согласие строкой под ней (без галочки, решение 2026-11-28) */}
            {!user && (
              <p className="text-center text-xs leading-snug text-faint">
                <ConsentText template={t.legal.consent.trial} labels={t.legal.consent.labels} />
              </p>
            )}
            {failed && <Alert>{t.auth.errors.trial}</Alert>}
          </div>
        </main>
      )}
    </div>
  );
}
