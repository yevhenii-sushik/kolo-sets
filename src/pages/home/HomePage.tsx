import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Lightbulb, RotateCw, ShieldCheck, Sprout, Trophy } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { useAuth } from "../../contexts/AuthContext";
import { TIPS_ICONS } from "../../data/home/tips";
import DailyGameWidget from "../../components/game/DailyGameWidget";
import { FirstSteps, FirstStepsGuides, useFirstSteps } from "../../components/onboarding/FirstSteps";
import { FEATURES } from "../../config/features";
import { isNewCard } from "../../utils/storage";
import { SESSION_CARDS, newLeftToday } from "../../perigee/plan";
import { SESSIONS_SHOWN, forecastSession, knowledge } from "../../perigee/forecast";
import { localDateKey } from "../../utils/progress";
import { medalCount } from "../../progression/medals";
import { getLanguageInfo } from "../../locales/languages";
import { plural, type PluralForms } from "../../utils/plural";
import { ButtonLink, Card, Heading, IconButton, Loading, Skeleton, Text, cx, useReveal } from "../../ui";
import { OrbitRing } from "../../components/progress/OrbitRing";
import { OrbitScene, type SceneKind } from "../../components/scenes/OrbitScene";
import { pickNudge } from "../../motivation/nudge";
import { useMediaQuery } from "../../hooks/useMediaQuery";

const MILESTONES = [10, 25, 50, 100, 200, 500];

// Главная: приветствие → что делать сейчас (у новичка — «Первые шаги», дальше — повторение, новые слова
// или наборы) с орбитой недели → знания → игра дня и совет (оба пока выключены). В главной карточке — «голос» Kolo (фраза по
// настоящим данным: перерыв, орбита недели, вчерашний счёт) и живая сцена под состояние слов (docs/roadmap.md, «Живой Kolo»).
// Главная зовёт на одну сессию, а не показывает гору, и считает знания, а не добавленное (шаг 12 в docs/specs/06-audit-fixes.md)
export default function HomePage() {
  const { t, language } = useI18n();
  const h = t.home;
  const { profile, collections, totalCards, profileLoading, contentReady, progression, loot, prefs } = useData();
  const { user } = useAuth();
  const locale = getLanguageInfo(language).htmlLang;
  const count = (n: number, forms: PluralForms) => plural(locale, n, forms);

  const firstSteps = useFirstSteps();
  const wide = useMediaQuery("(min-width: 640px)"); // sm: где стоит сцена главной карточки
  // Без наборов главная соврала бы: «Начни с первого набора», «0 слов», а через полсекунды
  // перескочила бы на «12 слов к повторению». Обычно наборы уже есть в кэше устройства и
  // скелетона не видно; он нужен при первом входе с устройства и пока наборов ещё нет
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

  // ── Орбита недели: то же кольцо, что в шапке, но крупно и с сегодняшним днём. Раньше здесь было кольцо карточек за день —
  // два одинаковых кольца с разным смыслом (находка Л4)
  const orbit = progression?.orbit;
  const orbitDone = orbit ? Math.min(orbit.days.length, orbit.goal) : 0;
  const todayCounted = !!orbit?.days.includes(localDateKey(new Date()));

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

  // ── Знания и веха: следующее круглое число слов, которые держатся неделю и дольше (почему не крепких — forecast.ts) ──
  const known = useMemo(() => knowledge(collections), [collections]);
  const nextMilestone = MILESTONES.find((m) => known.held < m) ?? null;
  const milestonePct = nextMilestone ? Math.min(100, Math.round((known.held / nextMilestone) * 100)) : 100;

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    const period = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : hour >= 18 && hour < 23 ? "evening" : "night";
    const options = h.greeting[period];
    return options[(hour + new Date().getDate()) % options.length];
  }, [h.greeting]);

  // Имя из профиля, а если его там нет (старые аккаунты) — из аккаунта, как в профиле
  const name = (profile?.displayName || user?.displayName)?.split(" ")[0] || (profileLoading ? "…" : h.guest);
  // Тот же счёт медалей, что в профиле (src/progression/medals.ts)
  const medals = medalCount({
    achievements: profile?.achievements ?? [],
    medals: loot.medals,
    legacyFlames: typeof profile?.legacyFlames === "number" ? profile.legacyFlames : null,
  });

  return (
    <div className="grid gap-4 sm:gap-5">
      {/* ── Приветствие ── */}
      <header className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {profile?.photoURL || user?.photoURL ? (
            <img src={profile?.photoURL || user?.photoURL || ""} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
          ) : (
            <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent-soft font-display text-lg font-extrabold text-accent-ink">
              {name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <Text size="sm" tone="muted">
              {greeting}
            </Text>
            <Heading size={1} className="truncate">
              {name}
            </Heading>
          </div>
        </div>
        <ButtonLink to="/profile" variant="secondary" size="sm" iconLeft={<Trophy size={16} />} aria-label={h.achievements} title={h.achievements}>
          {medals.unlocked}/{medals.total}
        </ButtonLink>
      </header>

      {/* ── Что делать сейчас: у новичка — «Первые шаги»; потом — повторение, новые слова или наборы; справа — орбита недели ── */}
      <FirstStepsGuides model={firstSteps} />
      {loading ? (
        <HomeSkeleton label={t.loading} />
      ) : (
      <div className={cx("grid gap-4 sm:gap-5", reveal)}>
      {firstSteps.mode !== "hidden" ? (
        <FirstSteps model={firstSteps} />
      ) : (
      <Card tone="inverse" padding="lg" className="relative grid gap-8 overflow-hidden sm:grid-cols-[1fr_auto] sm:items-center">
        {/* Сцена: на телефоне выглядывает из правого верхнего угла (орбита недели — внизу карточки), на широком
            экране обходит кольцо недели — слова-спутники кружат вокруг неё */}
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
          <Text tone="inverse">{now.text}</Text>
          <ButtonLink to={now.to} size="lg" iconRight={<ArrowRight size={18} />} className="mt-2">
            {now.button}
          </ButtonLink>
        </div>
        <div className="relative flex items-center gap-4 sm:grid sm:justify-items-center sm:gap-3 sm:text-center">
          {/* relative у кольца и подписи — чтобы они лежали поверх сцены */}
          <div className="relative grid shrink-0 place-items-center">
            {wide && (
              <OrbitScene kind={now.scene} tone="inverse" halo className="absolute left-1/2 top-1/2 h-68 w-68 -translate-x-1/2 -translate-y-1/2" />
            )}
            <span className="relative">
              {/* Сервер ещё ни разу не ответил — кольцо без цифр: «0 из 3» было бы неправдой */}
              <OrbitRing
                goal={orbit?.goal ?? 3}
                done={orbitDone}
                closed={orbit?.closed ?? false}
                size={112}
                track="inverse"
                label={orbit && `${t.orbit.label}: ${t.orbit.daysOf.replace("{done}", String(orbitDone)).replace("{goal}", String(orbit.goal))}`}
              >
                {orbit && (
                  <span className="font-display text-2xl font-extrabold tabular-nums text-on-inverse">
                    {orbitDone}
                    <span className="text-base text-on-inverse/50">/{orbit.goal}</span>
                  </span>
                )}
              </OrbitRing>
            </span>
          </div>
          <div className="relative">
            <p className="text-sm font-semibold text-on-inverse">{t.orbit.label}</p>
            {orbit && (
              <p className="flex items-center gap-1.5 text-sm text-on-inverse/75 sm:justify-center">
                {todayCounted && <Check size={14} strokeWidth={3} aria-hidden className="shrink-0" />}
                {todayCounted ? h.week.counted : orbit.closed ? h.week.closed : h.week.open}
              </p>
            )}
          </div>
        </div>
      </Card>
      )}

      {/* ── Знания и веха ── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={<Sprout size={18} />} value={known.working} label={count(known.working, h.stats.working)} hint={h.stats.workingHint} />
        <StatCard icon={<ShieldCheck size={18} />} value={known.strong} label={count(known.strong, h.stats.strong)} hint={h.stats.strongHint} />
        <Card className="col-span-2 grid content-between gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-fg">{h.milestone.label}</p>
            {nextMilestone && <p className="text-sm text-faint tabular-nums">{h.milestone.target.replace("{m}", String(nextMilestone))}</p>}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-track">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${milestonePct}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="h-full rounded-full bg-info"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">{nextMilestone ? count(nextMilestone - known.held, h.milestone.left) : h.milestone.done}</p>
            {/* Ведёт туда же, куда главная кнопка, — учить. Учить нечего или дневной лимит новых исчерпан — ссылки нет:
                «Учить» молча повело бы в обход лимита */}
            {now.to === "/learn" && (
              <Link to={now.to} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-accent-ink hover:underline underline-offset-2">
                {h.milestone.learn}
                <ArrowRight size={14} aria-hidden />
              </Link>
            )}
          </div>
        </Card>
      </div>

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

// Форма главной на время загрузки: крупная карточка «что делать сейчас», две цифры и веха
function HomeSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="grid gap-4 sm:gap-5">
        <Skeleton className="h-96 rounded-4xl sm:h-64" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton tone="surface" className="h-40 rounded-4xl" />
          <Skeleton tone="surface" className="h-40 rounded-4xl" />
          <Skeleton tone="surface" className="col-span-2 h-32 rounded-4xl lg:h-40" />
        </div>
      </div>
    </Loading>
  );
}

function StatCard({ icon, value, label, hint }: { icon: React.ReactNode; value: number; label: string; hint: string }) {
  return (
    // content-start: подписи бывают в одну и в две строки, а числа двух карточек должны стоять на одной высоте
    <Card className="grid content-start gap-6">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-inset text-muted">{icon}</span>
      <div>
        <p className="font-display text-3xl font-extrabold leading-none text-fg tabular-nums">{value}</p>
        <p className="mt-1.5 text-sm font-semibold text-fg">{label}</p>
        <p className="text-sm leading-snug text-muted">{hint}</p>
      </div>
    </Card>
  );
}
