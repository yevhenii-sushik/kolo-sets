import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight, Lightbulb, Medal, RotateCw, Sparkles } from "lucide-react";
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
import { rewardsAhead, type AheadRow } from "../../progression/ahead";
import { useAchievementProgress } from "../../hooks/useAchievementProgress";
import { getLanguageInfo } from "../../locales/languages";
import { plural, type PluralForms } from "../../utils/plural";
import { ButtonLink, Card, Heading, IconButton, Loading, Skeleton, Text, cx, useReveal } from "../../ui";
import { WeekDays, WeekStatus } from "../../components/progress/WeekOrbit";
import { OrbitScene, type SceneKind } from "../../components/scenes/OrbitScene";
import { pickNudge } from "../../motivation/nudge";
import { useMediaQuery } from "../../hooks/useMediaQuery";

// Главная — экран «Сегодня» (docs/specs/16-home.md, варианты Б и В): одна кнопка общей сессии Perigee — больше её
// нигде нет, — дни недели и «Уже близко» (награды, до которых ближе всего). Приветствие с именем, кубок, цифры
// знаний и веха убраны (решение 2026-12-23): имя и медали — в профиле, кольцо орбиты — в шапке.
// В главной карточке — «голос» Kolo (фраза по настоящим данным) и живая сцена под состояние слов (docs/roadmap.md,
// «Живой Kolo»). Главная зовёт на одну сессию, а не показывает гору (шаг 12 в docs/specs/06-audit-fixes.md)
export default function HomePage() {
  const { t, language } = useI18n();
  const h = t.home;
  const { profile, collections, totalCards, contentReady, progression, prefs } = useData();
  const locale = getLanguageInfo(language).htmlLang;
  const count = (n: number, forms: PluralForms) => plural(locale, n, forms);

  const firstSteps = useFirstSteps();
  const wide = useMediaQuery("(min-width: 640px)"); // sm: где стоит сцена главной карточки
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
        medal: nearMedal && { id: nearMedal.item.id, current: nearMedal.progress.current, target: nearMedal.progress.target },
      }),
    [progression?.xp, nearMedal],
  );
  const orbit = progression?.orbit;

  return (
    <div className="grid gap-4 sm:gap-5">
      {/* ── Что делать сейчас: у новичка — «Первые шаги»; потом — повторение, новые слова или наборы ── */}
      <FirstStepsGuides model={firstSteps} />
      {loading ? (
        <HomeSkeleton label={t.loading} />
      ) : (
      <div className={cx("grid gap-4 sm:gap-5", reveal)}>
      {firstSteps.mode !== "hidden" ? (
        <FirstSteps model={firstSteps} />
      ) : (
      <Card tone="inverse" padding="lg" className="relative grid gap-8 overflow-hidden sm:min-h-72 sm:grid-cols-[1fr_auto] sm:items-center">
        {/* Сцена: на телефоне выглядывает из правого верхнего угла, на широком экране стоит справа от текста */}
        {!wide && <OrbitScene kind={now.scene} tone="inverse" className="absolute -right-16 -top-16 h-52 w-52" />}
        <div className="relative grid justify-items-start gap-3">
          {nudge && (
            <p className="flex max-w-md items-start gap-2 pr-20 text-sm font-semibold leading-snug text-on-inverse/85 sm:pr-0">
              <span aria-hidden className="relative mt-1.5 flex h-2 w-2 shrink-0">
                <span className="absolute inset-0 rounded-full bg-accent motion-safe:animate-ping" />
                <span className="relative h-2 w-2 rounded-full bg-accent" />
              </span>
              {nudge}
            </p>
          )}
          <Heading size={1} as="h2" tone="inverse">
            {now.title}
          </Heading>
          <Text tone="inverse" className="max-w-md">
            {now.text}
          </Text>
          <ButtonLink to={now.to} size="lg" iconRight={<ArrowRight size={18} />} className="mt-2">
            {now.button}
          </ButtonLink>
        </div>
        {wide && <OrbitScene kind={now.scene} tone="inverse" halo className="relative h-56 w-56" />}
      </Card>
      )}

      {/* ── Неделя и «Уже близко». Сервер ещё ни разу не ответил — ни того ни другого: «0 из 3» было бы неправдой ── */}
      {orbit && (
        <div className={cx("grid gap-4 sm:gap-5", ahead.length > 0 && "md:grid-cols-2")}>
          <Card className="grid content-start gap-4">
            <Link to="/orbit" className="-m-1 flex items-center justify-between gap-3 rounded-xl p-1 transition-colors hover:bg-inset/60">
              <span className="text-sm font-semibold text-fg">{t.orbit.label}</span>
              <span className="flex items-center gap-1 text-sm text-muted tabular-nums">
                {t.orbit.daysOf.replace("{done}", String(Math.min(orbit.days.length, orbit.goal))).replace("{goal}", String(orbit.goal))}
                <ChevronRight size={16} aria-hidden />
              </span>
            </Link>
            <WeekDays orbit={orbit} />
            <WeekStatus orbit={orbit} />
          </Card>
          {ahead.length > 0 && (
            <Card className="grid content-start gap-2">
              <h2 className="mb-1 text-sm font-semibold text-fg">{h.ahead.title}</h2>
              <ul className="grid gap-1">
                {ahead.map((row) => (
                  <AheadItem key={row.kind} row={row} />
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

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

// Строка «Уже близко»: что это, сколько осталось и полоса. Ведёт туда, где награда видна целиком:
// уровень — к наградам, медаль — в профиль
function AheadItem({ row }: { row: AheadRow }) {
  const { t, language } = useI18n();
  const a = t.home.ahead;
  const locale = getLanguageInfo(language).htmlLang;
  const medal = row.kind === "medal" ? (t.profile.achievementsList as Record<string, { name: string; description: string } | undefined>)[row.id] : null;
  const item =
    row.kind === "level"
      ? { to: "/rewards", icon: <Sparkles size={18} />, title: t.orbit.moments.level.replace("{n}", String(row.level)), text: plural(locale, row.left, a.level.left) }
      : { to: "/profile", icon: <Medal size={18} />, title: medal?.name ?? "", text: medal?.description ?? "" };
  const pct = Math.min(100, Math.round((row.done / row.target) * 100));
  return (
    <li>
      <Link to={item.to} className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-inset/60">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink">{item.icon}</span>
        <span className="grid min-w-0 flex-1 gap-1.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm font-semibold text-fg">{item.title}</span>
            <span className="shrink-0 text-xs font-semibold text-faint tabular-nums">
              {row.done}/{row.target}
            </span>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-track">
            <motion.span
              className="block h-full rounded-full bg-accent"
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            />
          </span>
          <span className="truncate text-sm text-muted">{item.text}</span>
        </span>
      </Link>
    </li>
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

// Форма главной на время загрузки: крупная карточка «что делать сейчас», неделя и «Уже близко»
function HomeSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="grid gap-4 sm:gap-5">
        <Skeleton className="h-96 rounded-4xl sm:h-72" />
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2">
          <Skeleton tone="surface" className="h-44 rounded-4xl" />
          <Skeleton tone="surface" className="h-44 rounded-4xl" />
        </div>
      </div>
    </Loading>
  );
}
