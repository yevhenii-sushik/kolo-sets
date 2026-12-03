import { useState, useMemo, useCallback, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { UserProfile, Achievement } from "../../types";
import { ALL_ACHIEVEMENTS, achievementsFor, getAchievement, getAchievementProgress } from "../../utils/achievements";
import { formatDuration, getWeekStats } from "../../utils/progress";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import ActivityCalendar from "../../components/ActivityCalendar";
import AchievementCard from "../../components/AchievementCard";
import { OrbitRing } from "../../components/progress/OrbitRing";
import { RepairLine, Shields, WeekDays, WeekStatus } from "../../components/progress/WeekOrbit";
import { OrbitGoalModal } from "../../components/progress/OrbitGoalModal";
import { openOrbitShare } from "../../components/progress/ShareOrbitModal";
import { ProfileHeader } from "../../components/profile/ProfileHeader";
import { CapsuleArt } from "../../components/rewards/CapsuleArt";
import { CapsuleOpenModal } from "../../components/rewards/CapsuleOpenModal";
import { CAPSULE_ITEMS, COLLECTIONS } from "../../../server/core/items";
import { BETA_MEDAL } from "../../../server/core/loot";
import { countCards } from "../../../server/core/cards";
import { medalCount } from "../../progression/medals";
import { DUR, tween } from "../../design/motion";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  FlaskConical,
  GalleryVerticalEnd,
  Gift,
  ListChecks,
  Medal,
  RefreshCw,
  Share2,
  Sparkles,
  Target,
  Timer,
  User,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Badge, Button, Card, Heading, Loading, Segmented, Skeleton, Text, cx } from "../../ui";

const ACHIEVEMENTS_PREVIEW_COUNT = 3;

// Профиль (docs/specs/02-progression.md, 08-profile-orbit-motion.md): шапка «кто ты» с правкой вида на месте →
// орбита недели → строка наград → медали | статистика.
// Витрина и @имя спрятаны до соцфункций (docs/specs/06-audit-fixes.md, шаг 15): показывать их некому. Данные остаются
// в профиле и в usernames/, компонент витрины — components/rewards/Showcase.tsx
export default function ProfilePage() {
  const { t, language } = useI18n();
  const p = t.profile;
  const locale = getLanguageInfo(language).htmlLang;
  const navigate = useNavigate();
  const { user } = useAuth();
  // Профиль — про весь аккаунт: слова и наборы всех курсов
  const {
    profile: rawProfile,
    allTotalCards: totalCards,
    allCollections: collections,
    profileLoading,
    refreshProfile,
    progression,
    loot,
  } = useData();
  const [capsuleOpen, setCapsuleOpen] = useState(false);
  const r = t.rewards;
  const orbit = progression?.orbit;
  const legacyFlames: number | null = typeof rawProfile?.legacyFlames === "number" ? rawProfile.legacyFlames : null;
  const [tab, setTab] = useState<"medals" | "stats">("medals");
  const [goalOpen, setGoalOpen] = useState(false);

  // Приводим сырые данные из контекста к типу UserProfile для компонента
  const profile = useMemo<UserProfile | null>(() => {
    if (!rawProfile || !user) return null;
    const lastStudyDate =
      typeof rawProfile.lastStudyDate?.toDate === "function"
        ? rawProfile.lastStudyDate.toDate()
        : rawProfile.lastStudyDate
          ? new Date(rawProfile.lastStudyDate)
          : null;
    return {
      uid: user.uid,
      // Без имени (пробный аккаунт, регистрация без имени с 0.5.0) — «Гость», как на главной: авто-имя вида
      // user_omfc58ri выглядело как ошибка, а @имя спрятано до соцфункций
      displayName: user.displayName || rawProfile.displayName || t.home.guest,
      email: user.email || "",
      username: rawProfile.username ?? "",
      createdAt: rawProfile.createdAt?.toDate?.() ?? new Date(rawProfile.createdAt ?? Date.now()),
      stats: rawProfile.stats ?? {
        totalCards: 0,
        cardsLearned: 0,
        quizzesTaken: 0,
        flashcardSessions: 0,
        totalStudyTime: 0,
        perfectQuizzes: 0,
        gamesPlayed: 0,
      },
      lastStudyDate,
      achievements: rawProfile.achievements ?? [],
      studyHistory: rawProfile.studyHistory ?? [],
    };
  }, [rawProfile, user, t.home.guest]);

  const weekStats = useMemo(() => (profile ? getWeekStats(profile.studyHistory) : null), [profile]);
  // Медали за слова и наборы сервер считает по начатым словам (server/core/cards.ts) — прогресс считаем так же,
  // иначе после готового набора полоса «50 слов» полная, а медаль закрыта (docs/specs/06-audit-fixes.md, шаг 1)
  const started = useMemo(() => countCards(collections), [collections]);
  const progressOf = useCallback(
    (a: Achievement) =>
      getAchievementProgress(a, profile, started.startedCards, {
        collectionsCount: started.startedSets,
        hasCollection: collections.length > 0,
        orbit,
      }),
    [profile, started, collections.length, orbit],
  );

  const [achievementsOpen, setAchievementsOpen] = useState(false);

  // Последние разблокированные (achievements хранится в хронологическом
  // порядке — новые добавляются в конец, поэтому reverse даёт "последние").
  // Если разблокировано меньше 3 — докручиваем ближайшими к завершению,
  // чтобы превью никогда не выглядело пустым.
  const previewAchievements = useMemo<Achievement[]>(() => {
    if (!profile) return [];
    const unlocked = [...profile.achievements]
      .reverse()
      .map((id) => getAchievement(id))
      .filter((a): a is Achievement => !!a);

    if (unlocked.length >= ACHIEVEMENTS_PREVIEW_COUNT) {
      return unlocked.slice(0, ACHIEVEMENTS_PREVIEW_COUNT);
    }

    const lockedByProgress = ALL_ACHIEVEMENTS.filter((a) => !profile.achievements.includes(a.id))
      .map((a) => ({
        a,
        pct: progressOf(a).percentage,
      }))
      .sort((x, y) => y.pct - x.pct)
      .map((x) => x.a);

    return [...unlocked, ...lockedByProgress].slice(0, ACHIEVEMENTS_PREVIEW_COUNT);
  }, [profile, progressOf]);

  // Всё, что не попало в превью — раскрывается плавно под ним по клику,
  // а не переключается свапом всего грида
  const restAchievements = useMemo(() => {
    const previewIds = new Set(previewAchievements.map((a) => a.id));
    return achievementsFor(profile?.achievements ?? []).filter((a) => !previewIds.has(a.id));
  }, [previewAchievements, profile?.achievements]);

  // Скелетон — только при первом входе с устройства: дальше профиль сразу берётся из копии
  if (profileLoading && !profile)
    return (
      <Loading label={t.loading}>
        <div className="grid gap-4 sm:gap-5">
          <Skeleton tone="surface" className="h-96 rounded-4xl" />
          <div className="grid gap-4 sm:gap-5 md:grid-cols-[7fr_5fr]">
            <Skeleton className="h-64 rounded-4xl" />
            <Skeleton tone="surface" className="h-64 rounded-4xl" />
          </div>
        </div>
      </Loading>
    );

  // Заглушка когда профиль не загрузился
  if (!profile && !profileLoading) {
    return (
      <Card padding="lg" className="grid justify-items-center gap-3 py-12 text-center">
        <span className="mb-2 grid h-16 w-16 place-items-center rounded-full bg-inset text-faint">
          <User size={28} />
        </span>
        <Heading size={2}>{p.guestStub.title}</Heading>
        <Text tone="muted" className="max-w-sm">
          {p.guestStub.description}
        </Text>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={refreshProfile}>
            {p.guestStub.retry}
          </Button>
          <Button onClick={() => navigate("/login")}>{p.guestStub.toLogin}</Button>
        </div>
      </Card>
    );
  }

  if (!profile) return null;

  // Тот же счёт, что у кубка на главной
  const medals = medalCount({
    achievements: profile.achievements,
    medals: loot.medals,
    legacyFlames,
  });
  const days = (n: number) => plural(locale, n, t.shell.streak.days);
  const owned = CAPSULE_ITEMS.filter((i) => loot.inventory[i.id]).length;

  // grid-cols-1 = minmax(0, 1fr): без него обрезаемый текст (длинный email) растягивает колонку шире экрана
  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-5">
      <ProfileHeader
        stats={[
          {
            value: orbit?.streak ?? 0,
            label: plural(locale, orbit?.streak ?? 0, p.orbit.inRow),
          },
          { value: medals.unlocked, label: p.tabs.medals },
          {
            value: totalCards.toLocaleString(locale),
            label: p.stats.totalWords,
          },
        ]}
      />

      {/* ── Орбита недели ── */}
      {orbit && (
        <Card padding="lg" className="grid grid-cols-1 gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <OrbitRing goal={orbit.goal} done={orbit.days.length} closed={orbit.closed} size={64}>
                <span className="font-display text-xl font-extrabold tabular-nums text-fg">{orbit.streak}</span>
              </OrbitRing>
              <div>
                <Heading size={4} as="h2">
                  {p.orbit.title}
                </Heading>
                <p className="text-sm text-muted">{plural(locale, orbit.streak, t.orbit.inRow)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted">
                {p.orbit.goal}: <span className="font-semibold text-fg">{plural(locale, orbit.goal, t.orbit.goal.perWeek)}</span>
              </span>
              <Button variant="secondary" size="sm" iconLeft={<Target size={15} />} onClick={() => setGoalOpen(true)}>
                {p.orbit.change}
              </Button>
            </div>
          </div>

          <WeekDays orbit={orbit} />
          <RepairLine orbit={orbit} />
          <WeekStatus orbit={orbit} />

          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-5">
            <dl className="grid grid-cols-2 gap-x-10 gap-y-4">
              <div>
                <dt className="text-sm text-muted">{p.orbit.record}</dt>
                <dd className="font-display text-2xl font-extrabold tabular-nums text-fg">{orbit.longest}</dd>
              </div>
              <div title={t.orbit.shieldsHint}>
                <dt className="text-sm text-muted">{p.orbit.shields}</dt>
                <dd className="mt-1.5">
                  <Shields count={orbit.shields} label={p.orbit.shields} />
                </dd>
              </div>
            </dl>
            {/* Орбита картинкой для соцсетей (ShareOrbitModal) */}
            <Button variant="soft" size="sm" iconLeft={<Share2 size={15} />} onClick={openOrbitShare}>
              {t.orbit.share.action}
            </Button>
          </div>
          {orbit.nextGoal !== undefined && (
            <p className="text-sm text-faint">{p.orbit.next.replace("{value}", plural(locale, orbit.nextGoal, t.orbit.goal.perWeek))}</p>
          )}
        </Card>
      )}

      {/* ── Награды и коллекции: одна строка; сами коллекции и создание предметов — на странице наград ── */}
      <Card padding="sm" className="flex items-center gap-3 sm:gap-4">
        <Link to="/rewards" className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl sm:gap-4">
          {loot.capsules > 0 ? (
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fg">
              <CapsuleArt size={36} glow />
            </span>
          ) : (
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
              <Gift size={22} aria-hidden />
            </span>
          )}
          <span className="grid min-w-0">
            <span className="font-semibold text-fg">{p.rewardsRow.title}</span>
            <span className="truncate text-sm text-muted">
              {loot.capsules > 0
                ? plural(locale, loot.capsules, r.capsules.count)
                : p.rewardsRow.progress.replace("{n}", String(owned)).replace("{total}", String(CAPSULE_ITEMS.length))}
            </span>
          </span>
          {loot.capsules === 0 && <ChevronRight size={18} className="ml-auto shrink-0 text-faint" aria-hidden />}
        </Link>
        {loot.capsules > 0 && (
          <Button size="sm" iconLeft={<Sparkles size={15} />} onClick={() => setCapsuleOpen(true)}>
            {r.capsules.open}
          </Button>
        )}
      </Card>

      {/* ── Медали | Статистика ── */}
      <div className="mt-2 flex items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          label={p.tabs.medals}
          options={(["medals", "stats"] as const).map((id) => ({
            id,
            label: p.tabs[id],
          }))}
        />
        <AnimatePresence initial={false}>
          {tab === "medals" && (
            <motion.span key="count" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={tween(DUR.fast)}>
              <Badge tone="accent" className="tabular-nums">
                {medals.unlocked} / {medals.total}
              </Badge>
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          className="grid grid-cols-1 gap-4 sm:gap-5"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={tween(DUR.fast)}
        >
          {tab === "stats" && (
            <>
              {/* «Perigee и флэшкарты» — один счётчик на сервере (stats.flashcardSessions), раунды Блица — свой (gamesPlayed).
              На телефоне слова — во всю строку, остальные четыре — двумя парами */}
              <Card padding="lg" className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
                <Stat icon={<BookOpen size={18} />} value={totalCards} label={p.stats.totalWords} className="max-sm:col-span-2" />
                <Stat icon={<GalleryVerticalEnd size={18} />} value={profile.stats.flashcardSessions} label={p.stats.sessions} />
                <Stat icon={<ListChecks size={18} />} value={profile.stats.quizzesTaken} label={p.stats.quizzes} />
                <Stat icon={<Timer size={18} />} value={profile.stats.gamesPlayed ?? 0} label={p.stats.blitz} />
                <Stat icon={<Clock size={18} />} value={formatDuration(locale, profile.stats.totalStudyTime)} label={p.stats.inLearning} />
              </Card>

              <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1fr_2fr]">
                <Card padding="lg" className="grid content-start gap-4">
                  <Heading size={4} as="h2">
                    {p.stats.weekTitle}
                  </Heading>
                  {weekStats && (
                    <dl className="grid divide-y divide-line">
                      {[
                        {
                          label: p.stats.weekSessions,
                          value: weekStats.totalSessions,
                        },
                        {
                          label: p.stats.cardsStudied,
                          value: weekStats.totalCards,
                        },
                        {
                          label: p.stats.studyTime,
                          value: formatDuration(locale, weekStats.totalTime),
                        },
                      ].map((row) => (
                        <div key={row.label} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
                          <dt className="text-sm text-muted">{row.label}</dt>
                          <dd className="font-display text-xl font-extrabold tabular-nums text-fg">{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </Card>

                <Card padding="lg" className="grid content-start gap-4">
                  <Heading size={4} as="h2">
                    {p.activity}
                  </Heading>
                  <ActivityCalendar studyHistory={profile.studyHistory} />
                </Card>
              </div>
            </>
          )}

          {/* ── Медали: памятная за старые огоньки, превью из 3 достижений (последние или ближайшие),
          остальные плавно раскрываются под ним ── */}
          {tab === "medals" && (
            <section className="grid gap-4" aria-label={p.tabs.medals}>
              {loot.medals.includes(BETA_MEDAL) && (
                <Card padding="sm" radius="lg" className="flex items-center gap-4 bg-special-soft">
                  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-surface text-special">
                    <FlaskConical size={24} />
                  </span>
                  <div className="grid min-w-0 gap-0.5">
                    <h3 className="font-semibold leading-snug text-fg">{r.medal.beta.name}</h3>
                    <p className="text-sm leading-snug text-muted">{r.medal.beta.description}</p>
                  </div>
                </Card>
              )}
              {legacyFlames && (
                <Card padding="sm" radius="lg" className="flex items-center gap-4 bg-accent-soft">
                  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-surface">
                    <Flame size={24} className="fill-accent text-accent" />
                  </span>
                  <div className="grid min-w-0 gap-0.5">
                    <h3 className="font-semibold leading-snug text-fg">{p.legacyFlames.name}</h3>
                    <p className="text-sm leading-snug text-muted">{p.legacyFlames.description.replace("{days}", days(legacyFlames))}</p>
                  </div>
                </Card>
              )}

              {COLLECTIONS.filter((c) => loot.medals.includes(c.medal)).map((c) => (
                <Card key={c.medal} padding="sm" radius="lg" className="flex items-center gap-4 bg-accent-soft">
                  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-surface text-accent-ink">
                    <Medal size={24} />
                  </span>
                  <div className="grid min-w-0 gap-0.5">
                    <h3 className="font-semibold leading-snug text-fg">{r.medal.name.replace("{name}", r.collections.names[c.id])}</h3>
                    <p className="text-sm leading-snug text-muted">{r.medal.description}</p>
                  </div>
                </Card>
              ))}

              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {previewAchievements.map((achievement) => (
                  <AchievementCard
                    key={achievement.id}
                    achievement={achievement}
                    isUnlocked={profile.achievements.includes(achievement.id)}
                    progress={progressOf(achievement)}
                  />
                ))}
              </div>

              <AnimatePresence initial={false}>
                {achievementsOpen && (
                  <motion.div
                    key="rest-achievements"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
                    className="-mt-1 overflow-hidden"
                  >
                    <div className="grid gap-3 pt-1 md:grid-cols-2 lg:grid-cols-3">
                      {restAchievements.map((achievement) => (
                        <AchievementCard
                          key={achievement.id}
                          achievement={achievement}
                          isUnlocked={profile.achievements.includes(achievement.id)}
                          progress={progressOf(achievement)}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <Button
                variant="secondary"
                fullWidth
                aria-expanded={achievementsOpen}
                onClick={() => setAchievementsOpen((o) => !o)}
                iconRight={
                  <motion.span animate={{ rotate: achievementsOpen ? 180 : 0 }} transition={{ duration: 0.25 }} className="flex">
                    <ChevronDown size={16} />
                  </motion.span>
                }
              >
                {achievementsOpen ? p.showLess : p.showAll.replace("{n}", String(ALL_ACHIEVEMENTS.length))}
              </Button>
            </section>
          )}
        </motion.div>
      </AnimatePresence>

      <OrbitGoalModal open={goalOpen} onClose={() => setGoalOpen(false)} />
      <CapsuleOpenModal open={capsuleOpen} onClose={() => setCapsuleOpen(false)} />
    </div>
  );
}

function Stat({ icon, value, label, className }: { icon: ReactNode; value: ReactNode; label: string; className?: string }) {
  return (
    <div className={cx("grid content-start gap-3", className)}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-inset text-muted">{icon}</span>
      <div>
        <p className="font-display text-2xl font-extrabold leading-tight tabular-nums text-fg sm:text-3xl">{value}</p>
        <p className="mt-1 text-sm text-muted">{label}</p>
      </div>
    </div>
  );
}
