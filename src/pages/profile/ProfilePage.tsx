import { useState, useMemo, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { UserProfile, Achievement } from "../../types";
import { achievementsFor, getAchievementProgress } from "../../utils/achievements";
import { formatDuration } from "../../utils/progress";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { ProfileHeader } from "../../components/profile/ProfileHeader";
import { MedalShelf, MedalSheet, NearMedals, type ShelfMedal } from "../../components/profile/MedalShelf";
import { ProfileLanguages } from "../../components/profile/ProfileLanguages";
import { CapsuleArt } from "../../components/rewards/CapsuleArt";
import { CapsuleOpenModal } from "../../components/rewards/CapsuleOpenModal";
import { ItemArt } from "../../components/rewards/ItemArt";
import { CAPSULE_ITEMS, COLLECTIONS } from "../../../server/core/items";
import { BETA_MEDAL } from "../../../server/core/loot";
import { countCards } from "../../../server/core/cards";
import { medalCount } from "../../progression/medals";
import { closest } from "../../progression/medalShelf";
import {
  ChevronRight,
  Clock,
  Flame,
  FlaskConical,
  GalleryVerticalEnd,
  Gift,
  ListChecks,
  Medal,
  RefreshCw,
  Sparkles,
  Timer,
  User,
} from "lucide-react";
import { Button, Card, Heading, Loading, Skeleton, Text, cx, useReveal } from "../../ui";

const STRIP_SLOTS = 5;

// Профиль (docs/specs/02-progression.md, 08-profile-orbit-motion.md): карточка «кто ты» с правкой вида на месте →
// капсула, если есть → «почти получено» и полка медалей → мои языки, коллекции, цифры за всё время.
// Орбита — в шапке приложения и на своей странице /orbit.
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
  const reveal = useReveal(profileLoading && !rawProfile);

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

  // Все медали полки: памятные (бета, огоньки, собранные коллекции), нынешние достижения и прежние, если получены
  const shelf = useMemo<ShelfMedal[]>(() => {
    if (!profile) return [];
    const list = t.profile.achievementsList;
    const keepsakes: ShelfMedal[] = [];
    if (loot.medals.includes(BETA_MEDAL))
      keepsakes.push({
        id: BETA_MEDAL,
        icon: <FlaskConical size={26} />,
        name: r.medal.beta.name,
        description: r.medal.beta.description,
        unlocked: true,
        group: "keepsakes",
      });
    if (legacyFlames)
      keepsakes.push({
        id: "legacy_flames",
        icon: <Flame size={26} className="fill-accent text-accent" />,
        name: p.legacyFlames.name,
        description: p.legacyFlames.description.replace("{days}", plural(locale, legacyFlames, t.shell.streak.days)),
        unlocked: true,
        group: "keepsakes",
      });
    for (const c of COLLECTIONS.filter((c) => loot.medals.includes(c.medal)))
      keepsakes.push({
        id: c.medal,
        icon: <Medal size={26} />,
        name: r.medal.name.replace("{name}", r.collections.names[c.id]),
        description: r.medal.description,
        unlocked: true,
        group: "keepsakes",
      });
    const achievements = achievementsFor(profile.achievements).map<ShelfMedal>((a) => {
      const progress = progressOf(a);
      return {
        id: a.id,
        icon: a.icon,
        name: list[a.id].name,
        description: list[a.id].description,
        // Как в карточке достижения: выполненным считаем и по флагу, и по дошедшему до цели прогрессу
        unlocked: profile.achievements.includes(a.id) || progress.percentage >= 100,
        progress,
      };
    });
    return [...keepsakes, ...achievements];
  }, [profile, loot.medals, legacyFlames, progressOf, t, p, r, locale]);

  const near = useMemo(
    () =>
      closest(
        shelf.filter((m) => m.progress),
        shelf.filter((m) => m.unlocked).map((m) => m.id),
        (m) => m.progress!,
      ).map((x) => x.item),
    [shelf],
  );
  const [medalOpen, setMedalOpen] = useState<ShelfMedal | null>(null);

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
  const ownedItems = CAPSULE_ITEMS.filter((i) => loot.inventory[i.id]);
  // Полоса коллекций: последние найденные предметы, пустые места — сколько ещё ждёт
  const stripItems = ownedItems.slice(-STRIP_SLOTS).reverse();

  // grid-cols-1 = minmax(0, 1fr): без него обрезаемый текст растягивает колонку шире экрана
  return (
    <div className={cx("grid grid-cols-1 gap-4 sm:gap-5", reveal)}>
      <ProfileHeader
        stats={[
          {
            value: orbit?.streak ?? 0,
            label: plural(locale, orbit?.streak ?? 0, p.orbit.inRow),
          },
          { value: medals.unlocked, label: p.shelf.title },
          {
            value: totalCards.toLocaleString(locale),
            label: p.stats.totalWords,
          },
        ]}
      />

      {/* ── Капсула ждёт: главный повод зайти в профиль после тренировки ── */}
      {loot.capsules > 0 && (
        <button
          type="button"
          onClick={() => setCapsuleOpen(true)}
          className="flex w-full items-center gap-4 rounded-4xl bg-fg p-4 text-left text-on-inverse transition-transform duration-150 ease-out active:scale-[0.99] sm:px-6"
        >
          <CapsuleArt size={52} glow />
          <span className="grid min-w-0 flex-1">
            <span className="truncate font-display text-xl font-extrabold tabular-nums">{plural(locale, loot.capsules, r.capsules.count)}</span>
            <span className="truncate text-sm text-on-inverse/70">{r.capsules.open}</span>
          </span>
          <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
            <Sparkles size={20} />
          </span>
        </button>
      )}

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[3fr_2fr]">
        <div className="grid grid-cols-1 gap-4 sm:gap-5">
          <NearMedals items={near} onOpen={setMedalOpen} />
          <MedalShelf medals={shelf} onOpen={setMedalOpen} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-5">
          <ProfileLanguages />

          {/* ── Коллекции: картинки найденного и сколько ещё ждёт; сами коллекции — на странице наград ── */}
          <Link to="/rewards" className="group rounded-4xl">
            <Card padding="lg" className="grid gap-4 transition-colors group-hover:border-faint/40">
              <span className="flex items-center justify-between gap-3">
                <Heading size={4} as="h2">
                  {r.collections.title}
                </Heading>
                <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
              </span>
              <span className="grid grid-cols-5 gap-2">
                {Array.from({ length: STRIP_SLOTS }, (_, i) =>
                  stripItems[i] ? (
                    <ItemArt key={stripItems[i].id} id={stripItems[i].id} size={56} className="aspect-square h-auto! w-full!" />
                  ) : (
                    <span key={i} aria-hidden className="grid aspect-square place-items-center rounded-2xl border-2 border-dashed border-line text-hint">
                      <Gift size={18} />
                    </span>
                  ),
                )}
              </span>
              <span className="text-sm text-muted">
                {p.rewardsRow.progress.replace("{n}", String(ownedItems.length)).replace("{total}", String(CAPSULE_ITEMS.length))}
              </span>
            </Card>
          </Link>

          {/* ── За всё время: короткая строка цифр вместо отдельной вкладки ── */}
          <Card padding="lg" className="grid content-start gap-4">
            <Heading size={4} as="h2">
              {p.allTime}
            </Heading>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
              {[
                { icon: <GalleryVerticalEnd size={16} />, label: p.stats.sessions, value: profile.stats.flashcardSessions },
                { icon: <ListChecks size={16} />, label: p.stats.quizzes, value: profile.stats.quizzesTaken },
                { icon: <Timer size={16} />, label: p.stats.blitz, value: profile.stats.gamesPlayed ?? 0 },
                { icon: <Clock size={16} />, label: p.stats.inLearning, value: formatDuration(locale, profile.stats.totalStudyTime) },
              ].map((row) => (
                <div key={row.label} className="flex flex-col-reverse justify-end gap-1">
                  <dt className="flex items-center gap-1.5 text-sm text-muted">
                    <span aria-hidden className="text-faint">
                      {row.icon}
                    </span>
                    {row.label}
                  </dt>
                  <dd className="font-display text-2xl font-extrabold tabular-nums text-fg">{row.value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>

      <MedalSheet medal={medalOpen} owner={profile.displayName} onClose={() => setMedalOpen(null)} />
      <CapsuleOpenModal open={capsuleOpen} onClose={() => setCapsuleOpen(false)} />
    </div>
  );
}
