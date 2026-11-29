import { Achievement, AchievementType, SessionExtras } from '../types';

// Названия и описания — в переводах: t.profile.achievementsList[id]
export const ALL_ACHIEVEMENTS: Achievement[] = [
  // --- First steps ---
  { id: AchievementType.FIRST_COLLECTION, icon: '📚' },
  { id: AchievementType.FIRST_STUDY, icon: '🎯' },
  // --- Орбиты подряд: серия в Kolo одна — недели (docs/specs/02-progression.md) ---
  { id: AchievementType.ORBITS_2, icon: '🛰️' },
  { id: AchievementType.ORBITS_4, icon: '🌙' },
  { id: AchievementType.ORBITS_8, icon: '☄️' },
  { id: AchievementType.ORBITS_12, icon: '🪐' },
  { id: AchievementType.ORBITS_26, icon: '🌍' },
  { id: AchievementType.ORBITS_52, icon: '☀️' },
  // --- Card count milestones ---
  { id: AchievementType.CARDS_10, icon: '📖' },
  { id: AchievementType.CARDS_25, icon: '🌱' },
  { id: AchievementType.CARDS_50, icon: '🎴' },
  { id: AchievementType.CARDS_100, icon: '🏅' },
  { id: AchievementType.CARDS_200, icon: '📚' },
  { id: AchievementType.CARDS_500, icon: '⭐' },
  { id: AchievementType.CARDS_1000, icon: '🧠' },
  // --- Flashcard sessions ---
  { id: AchievementType.FLASHCARDS_1, icon: '🃏' },
  { id: AchievementType.FLASHCARDS_10, icon: '🎴' },
  { id: AchievementType.FLASHCARDS_50, icon: '🌟' },
  { id: AchievementType.FLASHCARDS_100, icon: '🦅' },
  // --- Quiz sessions ---
  { id: AchievementType.QUIZ_1, icon: '❓' },
  { id: AchievementType.QUIZ_10, icon: '📊' },
  { id: AchievementType.QUIZ_50, icon: '🎓' },
  { id: AchievementType.QUIZ_100, icon: '🏆' },
  // --- Perfect quizzes ---
  { id: AchievementType.PERFECT_QUIZ, icon: '💯' },
  { id: AchievementType.PERFECT_QUIZZES_3, icon: '✨' },
  { id: AchievementType.PERFECT_QUIZZES_10, icon: '🤖' },
  // --- Collections ---
  { id: AchievementType.COLLECTIONS_3, icon: '📂' },
  { id: AchievementType.COLLECTIONS_5, icon: '🗂️' },
  // --- Special session-based ---
  { id: AchievementType.NIGHT_OWL, icon: '🦉' },
  { id: AchievementType.EARLY_BIRD, icon: '🌅' },
  { id: AchievementType.MARATHON, icon: '🏃' },
  { id: AchievementType.SPEED_DEMON, icon: '⚡' },
  { id: AchievementType.ALL_KNOW, icon: '🌈' },
  { id: AchievementType.COMEBACK, icon: '🔄' },
];

// Медали за дни подряд: с недельными орбитами они спорили и при цели 3 дня были недостижимы (находка Л1, шаг 13 в
// docs/specs/06-audit-fixes.md). Новых не выдаём; кто успел получить, у того они остаются — в профиле и на витрине
export const RETIRED_ACHIEVEMENTS: Achievement[] = [
  { id: AchievementType.STREAK_3, icon: '🔥' },
  { id: AchievementType.STREAK_7, icon: '💪' },
  { id: AchievementType.STREAK_14, icon: '💎' },
  { id: AchievementType.STREAK_30, icon: '👑' },
  { id: AchievementType.STREAK_60, icon: '🌙' },
  { id: AchievementType.STREAK_100, icon: '🏆' },
];

/** Что показывать человеку: все нынешние и те из прежних, что у него уже есть */
export const achievementsFor = (unlocked: readonly string[]): Achievement[] => [
  ...ALL_ACHIEVEMENTS,
  ...RETIRED_ACHIEVEMENTS.filter((a) => unlocked.includes(a.id)),
];

// Сколько орбит подряд нужно для медали
export const ORBIT_MEDALS: [AchievementType, number][] = [
  [AchievementType.ORBITS_2, 2],
  [AchievementType.ORBITS_4, 4],
  [AchievementType.ORBITS_8, 8],
  [AchievementType.ORBITS_12, 12],
  [AchievementType.ORBITS_26, 26],
  [AchievementType.ORBITS_52, 52],
];

/** Серия орбит: сейчас и рекорд (OrbitState) */
export interface OrbitRun {
  streak: number;
  longest: number;
}

// «Скоростной демон» в Блице: столько ответов за минутный раунд (в среднем быстрее 2 с на ответ)
export const BLITZ_DEMON_ANSWERS = 30;

// Какие достижения открылись. «За тренировку» (сова, марафон, без ошибок…) проверяются,
// только если передан session — иначе создание набора ночью открыло бы «Сову».
export const checkAndUnlockAchievements = (
  profile: any,
  totalCards: number,
  // collectionsCount и totalCards сервер считает по начатым словам; hasCollection — есть хоть один набор
  // (server/core/cards.ts, docs/specs/05-ready-sets.md)
  // orbit — только у тренировки: медали за орбиты, как и всё остальное, приносит практика
  options: { collectionsCount?: number; hasCollection?: boolean; session?: SessionExtras; orbit?: OrbitRun } = {}
): AchievementType[] => {
  const newAchievements: AchievementType[] = [];
  const unlockedSet = new Set<string>(profile.achievements ?? []);
  const stats = profile.stats ?? {};
  const extras = options.session;
  const isFromSession = extras !== undefined;

  const check = (id: AchievementType, condition: boolean) => {
    if (condition && !unlockedSet.has(id)) newAchievements.push(id);
  };

  const collectionsCount = options.collectionsCount ?? 0;
  const flashcardSessions = stats.flashcardSessions ?? 0;
  const quizzesTaken = stats.quizzesTaken ?? 0;
  const perfectQuizzes = stats.perfectQuizzes ?? 0;
  const gamesPlayed = stats.gamesPlayed ?? 0;

  // First steps
  // Первый набор — разовая медаль первого шага: за любой набор, свой или готовый
  check(AchievementType.FIRST_COLLECTION, options.hasCollection === true || collectionsCount >= 1 || totalCards > 0);
  // Первая тренировка — любая, и раунд Блица тоже: он засчитывается в орбиту наравне с остальными
  check(AchievementType.FIRST_STUDY, flashcardSessions > 0 || quizzesTaken > 0 || gamesPlayed > 0);

  // Орбиты подряд — по рекорду: серия могла прерваться до того, как медали появились
  const longest = options.orbit?.longest ?? 0;
  for (const [id, n] of ORBIT_MEDALS) check(id, longest >= n);

  // Card counts
  check(AchievementType.CARDS_10, totalCards >= 10);
  check(AchievementType.CARDS_25, totalCards >= 25);
  check(AchievementType.CARDS_50, totalCards >= 50);
  check(AchievementType.CARDS_100, totalCards >= 100);
  check(AchievementType.CARDS_200, totalCards >= 200);
  check(AchievementType.CARDS_500, totalCards >= 500);
  check(AchievementType.CARDS_1000, totalCards >= 1000);

  // Flashcard sessions
  check(AchievementType.FLASHCARDS_1, flashcardSessions >= 1);
  check(AchievementType.FLASHCARDS_10, flashcardSessions >= 10);
  check(AchievementType.FLASHCARDS_50, flashcardSessions >= 50);
  check(AchievementType.FLASHCARDS_100, flashcardSessions >= 100);

  // Quiz sessions
  check(AchievementType.QUIZ_1, quizzesTaken >= 1);
  check(AchievementType.QUIZ_10, quizzesTaken >= 10);
  check(AchievementType.QUIZ_50, quizzesTaken >= 50);
  check(AchievementType.QUIZ_100, quizzesTaken >= 100);

  // Perfect quizzes
  check(AchievementType.PERFECT_QUIZ, perfectQuizzes >= 1);
  check(AchievementType.PERFECT_QUIZZES_3, perfectQuizzes >= 3);
  check(AchievementType.PERFECT_QUIZZES_10, perfectQuizzes >= 10);

  // Collections
  check(AchievementType.COLLECTIONS_3, collectionsCount >= 3);
  check(AchievementType.COLLECTIONS_5, collectionsCount >= 5);

  // Session-specific achievements (only when called from a session)
  if (isFromSession) {
    const hour = extras?.hour ?? new Date().getHours();
    check(AchievementType.NIGHT_OWL, hour >= 0 && hour < 5);
    check(AchievementType.EARLY_BIRD, hour >= 5 && hour < 7);

    if (extras?.duration !== undefined) {
      check(AchievementType.MARATHON, extras.duration >= 1800);
    }

    if (extras?.allKnow) {
      check(AchievementType.ALL_KNOW, true);
    }

    // Быстро — и при этом верно: раньше достижение давали за быстрые нажатия наугад
    if (extras?.quizQuestions !== undefined && extras?.duration !== undefined && extras.quizQuestions >= 5) {
      const secPerQuestion = extras.duration / extras.quizQuestions;
      const accuracy = (extras.quizCorrect ?? 0) / extras.quizQuestions;
      check(AchievementType.SPEED_DEMON, secPerQuestion < 5 && accuracy >= 0.8);
    }
    // В Блице время у всех одно — минута, поэтому мерило другое: 30 ответов за раунд, и тоже от 80% верно
    if (extras?.blitzAnswers !== undefined && extras.blitzAnswers >= BLITZ_DEMON_ANSWERS) {
      check(AchievementType.SPEED_DEMON, (extras.blitzCorrect ?? 0) / extras.blitzAnswers >= 0.8);
    }

    if (extras?.isComeback) {
      check(AchievementType.COMEBACK, true);
    }
  }

  return newAchievements;
};

export const getAchievement = (id: AchievementType): Achievement | undefined =>
  ALL_ACHIEVEMENTS.find(a => a.id === id) ?? RETIRED_ACHIEVEMENTS.find(a => a.id === id);

export const getUnlockedAchievements = (profile: any): Achievement[] =>
  (profile.achievements ?? [])
    .map((id: AchievementType) => getAchievement(id))
    .filter(Boolean) as Achievement[];

// Прогресс к достижению — по тем же правилам и тем же числам, что checkAndUnlockAchievements на сервере:
// totalCards и collectionsCount — начатые слова и наборы (countCards из server/core/cards.ts), hasCollection —
// есть хоть один набор. Раньше профиль передавал все слова, и после готового набора «50 слов» стояло на 50/50
// закрытым (docs/specs/06-audit-fixes.md, шаг 1)
export const getAchievementProgress = (
  achievement: Achievement,
  profile: any,
  totalCards: number,
  options: { collectionsCount?: number; hasCollection?: boolean; orbit?: OrbitRun } = {}
): { current: number; target: number; percentage: number } => {
  const stats = profile.stats ?? {};
  const flashcardSessions = stats.flashcardSessions ?? 0;
  const quizzesTaken = stats.quizzesTaken ?? 0;
  const perfectQuizzes = stats.perfectQuizzes ?? 0;
  const gamesPlayed = stats.gamesPlayed ?? 0;
  const collectionsCount = options.collectionsCount ?? 0;

  let current = 0;
  let target = 1;

  switch (achievement.id) {
    case AchievementType.FIRST_COLLECTION:
      current = options.hasCollection === true || collectionsCount > 0 || totalCards > 0 ? 1 : 0;
      break;
    case AchievementType.FIRST_STUDY:
      current = flashcardSessions + quizzesTaken + gamesPlayed > 0 ? 1 : 0;
      break;

    case AchievementType.ORBITS_2:
    case AchievementType.ORBITS_4:
    case AchievementType.ORBITS_8:
    case AchievementType.ORBITS_12:
    case AchievementType.ORBITS_26:
    case AchievementType.ORBITS_52: {
      target = ORBIT_MEDALS.find(([id]) => id === achievement.id)![1];
      // Открывает рекорд, а копится нынешняя серия: «3 из 4» по старому рекорду обещало бы медаль за одну неделю
      const { streak = 0, longest = 0 } = options.orbit ?? {};
      current = longest >= target ? target : Math.min(streak, target);
      break;
    }

    case AchievementType.CARDS_10:   current = Math.min(totalCards, 10);   target = 10;   break;
    case AchievementType.CARDS_25:   current = Math.min(totalCards, 25);   target = 25;   break;
    case AchievementType.CARDS_50:   current = Math.min(totalCards, 50);   target = 50;   break;
    case AchievementType.CARDS_100:  current = Math.min(totalCards, 100);  target = 100;  break;
    case AchievementType.CARDS_200:  current = Math.min(totalCards, 200);  target = 200;  break;
    case AchievementType.CARDS_500:  current = Math.min(totalCards, 500);  target = 500;  break;
    case AchievementType.CARDS_1000: current = Math.min(totalCards, 1000); target = 1000; break;

    case AchievementType.FLASHCARDS_1:   current = Math.min(flashcardSessions, 1);   break;
    case AchievementType.FLASHCARDS_10:  current = Math.min(flashcardSessions, 10);  target = 10;  break;
    case AchievementType.FLASHCARDS_50:  current = Math.min(flashcardSessions, 50);  target = 50;  break;
    case AchievementType.FLASHCARDS_100: current = Math.min(flashcardSessions, 100); target = 100; break;

    case AchievementType.QUIZ_1:   current = Math.min(quizzesTaken, 1);   break;
    case AchievementType.QUIZ_10:  current = Math.min(quizzesTaken, 10);  target = 10;  break;
    case AchievementType.QUIZ_50:  current = Math.min(quizzesTaken, 50);  target = 50;  break;
    case AchievementType.QUIZ_100: current = Math.min(quizzesTaken, 100); target = 100; break;

    case AchievementType.PERFECT_QUIZ:     current = perfectQuizzes > 0 ? 1 : 0;             break;
    case AchievementType.PERFECT_QUIZZES_3:  current = Math.min(perfectQuizzes, 3);  target = 3;  break;
    case AchievementType.PERFECT_QUIZZES_10: current = Math.min(perfectQuizzes, 10); target = 10; break;

    case AchievementType.COLLECTIONS_3: current = Math.min(collectionsCount, 3); target = 3; break;
    case AchievementType.COLLECTIONS_5: current = Math.min(collectionsCount, 5); target = 5; break;

    // One-shot session achievements — either done or not
    case AchievementType.NIGHT_OWL:
    case AchievementType.EARLY_BIRD:
    case AchievementType.MARATHON:
    case AchievementType.SPEED_DEMON:
    case AchievementType.ALL_KNOW:
    case AchievementType.COMEBACK:
      current = 0;
      target = 1;
      break;
  }

  const percentage = target > 0 ? Math.round((current / target) * 100) : 0;
  return { current, target, percentage };
};
