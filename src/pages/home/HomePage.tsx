import { useState, useMemo } from "react";
import { Lightbulb, RotateCw } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { TIPS_ICONS } from "../../data/home/tips";
import DailyGameWidget from "../../components/game/DailyGameWidget";
import { FirstSteps, FirstStepsGuides, useFirstSteps } from "../../components/onboarding/FirstSteps";
import { FEATURES } from "../../config/features";
import { isNewCard } from "../../utils/storage";
import { SESSION_CARDS, newLeftToday } from "../../perigee/plan";
import { SESSIONS_SHOWN, forecastSession } from "../../perigee/forecast";
import { localDateKey } from "../../utils/progress";
import { achievementsFor } from "../../utils/achievements";
import { closest } from "../../progression/medalShelf";
import { rewardsAhead } from "../../progression/ahead";
import { useAchievementProgress } from "../../hooks/useAchievementProgress";
import { getLanguageInfo } from "../../locales/languages";
import { plural, type PluralForms } from "../../utils/plural";
import { Card, Heading, IconButton, Loading, Skeleton, cx, useReveal } from "../../ui";
import { HomeHeader, AheadTiles } from "../../components/home/HomeParts";
import { OrbitHero } from "../../components/home/OrbitHero";
import type { SceneKind } from "../../components/scenes/OrbitScene";
import { pickNudge } from "../../motivation/nudge";

// Главная — экран «Сегодня» (docs/specs/16-home.md, варианты Б и В): аватар в надетом кольце и приветствие, главная
// карточка с орбитой настоящих слов следующей сессии и одной кнопкой общей сессии Perigee (больше её нигде нет),
// неделя полосой и «Уже близко» — капсула за уровень и ближайшая медаль. Цифры знаний, веха и кубок убраны
// (решение 2026-12-23).
// В главной карточке — «голос» Kolo (фраза по настоящим данным) и живая сцена под состояние слов (docs/roadmap.md,
// «Живой Kolo»). Главная зовёт на одну сессию, а не показывает гору (шаг 12 в docs/specs/06-audit-fixes.md)
export default function HomePage() {
  const { t, language } = useI18n();
  const h = t.home;
  const { profile, collections, totalCards, contentReady, progression, prefs } = useData();
  const locale = getLanguageInfo(language).htmlLang;
  const count = (n: number, forms: PluralForms) => plural(locale, n, forms);

  const firstSteps = useFirstSteps();
  // Без наборов главная соврала бы: «Начни с первого набора», а через полсекунды перескочила бы на
  // «12 слов к повторению». Обычно наборы уже есть в кэше устройства и скелетона не видно; он нужен при
  // первом входе с устройства и пока наборов ещё нет
  const loading = !contentReady;
  const reveal = useReveal(loading);

  // ── Что делать сейчас ──
  // Новые слова ещё не тренировались — они не «к повторению», но и «всё повторено» про них говорить нельзя
  const newCount = useMemo(() => collections.reduce((n, col) => n + col.cards.filter(isNewCard).length, 0), [collections]);
  // Главная кнопка — сессия Perigee (docs/specs/perigee.md); исчерпан дневной лимит новых — предлагаем ещё, но не навязываем
  const dailyNew = prefs.dailyNew;
  const newAllowed = useMemo(() => newLeftToday(collections, new Date(), dailyNew), [collections, dailyNew]);
  // Сколько займёт сессия и сколько их до чистого расписания. Сколько всего слов ждёт, не говорим: «312 слов» — стена
  const session = useMemo(
    () => forecastSession(collections, profile?.studyHistory ?? [], new Date(), dailyNew),
    [collections, profile?.studyHistory, dailyNew],
  );
  const dueText =
    session.sessions > SESSIONS_SHOWN
      ? h.review.dueMany
      : session.sessions > 1
        ? count(session.sessions, h.review.dueSome)
        : count(session.due, h.review.dueOne);
  // Сцена рассказывает то же, что заголовок: слова уплывают (повторить), заходят на орбиту (новые),
  // орбита пуста (начать), луна (на сегодня хватит), всё спокойно (повторено)
  const now: { title: string; text: string; button: string; to: string; scene: SceneKind } =
    session.due > 0
      ? { title: count(session.minutes, h.review.sessionTitle), text: dueText.replace("{w}", String(SESSION_CARDS)), button: h.review.dueButton, to: "/learn", scene: "drift" }
      : collections.length === 0
        ? { title: h.review.startTitle, text: h.review.startText, button: h.review.startButton, to: "/words?new=1", scene: "empty" }
        : totalCards === 0
          ? { title: h.review.emptyTitle, text: h.review.emptyText, button: h.review.emptyButton, to: `/collection/${collections[0].id}/edit`, scene: "empty" }
          : newCount > 0 && newAllowed > 0
            ? { title: count(session.minutes, h.review.sessionTitle), text: count(session.fresh, h.review.newText), button: h.review.newButton, to: "/learn", scene: "launch" }
            : newCount > 0
            ? { title: h.review.limitTitle, text: h.review.limitText, button: h.review.limitButton, to: "/learn?extra=1", scene: "rest" }
            : { title: h.review.doneTitle, text: h.review.doneText, button: h.review.doneButton, to: "/words", scene: "calm" };
  const todayStudied = useMemo(() => {
    // Ключ дня — по местному времени: так сервер записывает историю (docs/specs/00-server.md)
    const today = localDateKey(new Date());
    return profile?.studyHistory?.find((d: any) => d.date === today)?.cardsStudied ?? 0;
  }, [profile?.studyHistory]);

  // «Голос» главной: что сказать именно сейчас (src/motivation/nudge.ts). Пока наборов нет, говорить
  // о перерывах и орбитах рано — там и так «Начни с первого набора»
  const nudge = useMemo(() => {
    if (collections.length === 0 || totalCards === 0) return null;
    const date = new Date();
    const n = pickNudge({
      today: localDateKey(date),
      hour: date.getHours(),
      todayStudied,
      dueCount: session.due,
      history: profile?.studyHistory ?? [],
      orbit: progression?.orbit,
      genericCount: h.nudge.generic.length,
    });
    if (n.key === "generic") return h.nudge.generic[n.index];
    const line = h.nudge[n.key];
    return typeof line === "string" ? line : count(n.n ?? 0, line);
  }, [collections.length, totalCards, todayStudied, session.due, profile?.studyHistory, progression?.orbit, h, locale]);

  // ── Уже близко: уровень и ближайшая медаль (src/progression/ahead.ts). Медаль — как «почти получено»
  // в профиле: тот же расчёт прогресса (hooks/useAchievementProgress)
  const progressOf = useAchievementProgress();
  const unlocked = useMemo<string[]>(() => profile?.achievements ?? [], [profile?.achievements]);
  const nearMedal = useMemo(() => closest(achievementsFor(unlocked), unlocked, progressOf, 1)[0], [unlocked, progressOf]);
  const ahead = useMemo(
    () =>
      rewardsAhead({
        xp: progression?.xp,
        medal: nearMedal && { id: nearMedal.item.id, icon: nearMedal.item.icon, current: nearMedal.progress.current, target: nearMedal.progress.target },
      }),
    [progression?.xp, nearMedal],
  );
  const orbit = progression?.orbit;

  return (
    <div className="grid gap-5 sm:gap-6">
      {/* У новичка вместо неба — «Первые шаги» под обычной шапкой: кнопка «Учить» там была бы второй главной */}
      {firstSteps.mode !== "hidden" && <HomeHeader />}
      <FirstStepsGuides model={firstSteps} />
      {loading ? (
        <HomeSkeleton label={t.loading} />
      ) : (
      <div className={cx("grid gap-5 sm:gap-6", reveal)}>
      {firstSteps.mode !== "hidden" ? <FirstSteps model={firstSteps} /> : <OrbitHero now={now} nudge={nudge} orbit={orbit} />}

      <AheadTiles rows={ahead} />

      </div>
      )}

      {/* ── Игра дня и совет — оба пока выключены (config/features.ts) ── */}
      {(FEATURES.dailyGame || FEATURES.tipOfDay) && (
        <div className={cx("grid gap-4", FEATURES.dailyGame && FEATURES.tipOfDay && "md:grid-cols-2")}>
          {FEATURES.dailyGame && <DailyGameWidget />}
          {FEATURES.tipOfDay && <TipOfDay />}
        </div>
      )}
    </div>
  );
}

// Совет дня: случайный из home.tips, обновляется по кнопке. Выключен флагом FEATURES.tipOfDay
function TipOfDay() {
  const { t } = useI18n();
  const h = t.home;
  const tipKeys = useMemo(() => Object.keys(h.tips), [h.tips]);
  const [tipKey, setTipKey] = useState(() => tipKeys[Math.floor(Math.random() * tipKeys.length)]);
  const tip = useMemo(() => {
    const tips = h.tips as Record<string, { category: string; text: string }>;
    const data = tips[tipKey] ?? tips[tipKeys[0]];
    return { icon: TIPS_ICONS[tipKey] ?? "💡", ...data };
  }, [tipKey, h.tips, tipKeys]);
  const refreshTip = () => setTipKey(tipKeys[Math.floor(Math.random() * tipKeys.length)]);

  return (
    <Card className="grid content-start gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Lightbulb size={18} className="text-accent-ink" />
          <Heading size={4} as="h2">
            {h.tip.title}
          </Heading>
        </div>
        <IconButton size="sm" label={h.tipRefresh} onClick={refreshTip}>
          <RotateCw size={16} />
        </IconButton>
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={tip.text}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="flex items-start gap-4"
        >
          <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-inset text-2xl">
            {tip.icon}
          </span>
          <div className="grid gap-1">
            <p className="text-xs font-semibold text-accent-ink">{tip.category}</p>
            <p className="text-sm leading-snug text-fg">{tip.text}</p>
          </div>
        </motion.div>
      </AnimatePresence>
    </Card>
  );
}

// Форма главной на время загрузки: небо с планетой и две плитки «Уже близко»
function HomeSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="grid gap-4 sm:gap-5">
        <Skeleton className="h-160 rounded-4xl md:h-96" />
        <div className="grid grid-cols-2 gap-4">
          <Skeleton tone="surface" className="h-44 rounded-4xl" />
          <Skeleton tone="surface" className="h-44 rounded-4xl" />
        </div>
      </div>
    </Loading>
  );
}
