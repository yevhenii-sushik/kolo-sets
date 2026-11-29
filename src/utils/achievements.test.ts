import { describe, expect, it } from "vitest";
import { ALL_ACHIEVEMENTS, ORBIT_MEDALS, RETIRED_ACHIEVEMENTS, achievementsFor, checkAndUnlockAchievements, getAchievement, getAchievementProgress } from "./achievements";
import { AchievementType } from "../types";

// Достижения «за тренировку» проверяются только с данными сессии — у них нет прогресса
const SESSION_ONLY = new Set<AchievementType>([
  AchievementType.NIGHT_OWL,
  AchievementType.EARLY_BIRD,
  AchievementType.MARATHON,
  AchievementType.SPEED_DEMON,
  AchievementType.ALL_KNOW,
  AchievementType.COMEBACK,
]);

interface Case {
  name: string;
  profile: { stats: Record<string, number>; achievements: string[] };
  cards: number;
  options: { collectionsCount: number; hasCollection: boolean; orbit?: { streak: number; longest: number } };
}

const cases: Case[] = [
  { name: "новичок", profile: { stats: {}, achievements: [] }, cards: 0, options: { collectionsCount: 0, hasCollection: false } },
  // Взял готовый набор и ни разу не учил: начатых слов и наборов нет
  { name: "готовый набор без тренировок", profile: { stats: {}, achievements: [] }, cards: 0, options: { collectionsCount: 0, hasCollection: true } },
  { name: "только Блиц", profile: { stats: { gamesPlayed: 3 }, achievements: [] }, cards: 12, options: { collectionsCount: 1, hasCollection: true } },
  {
    name: "занимается давно",
    profile: { stats: { flashcardSessions: 55, quizzesTaken: 12, perfectQuizzes: 4, gamesPlayed: 9 }, achievements: [] },
    cards: 230,
    options: { collectionsCount: 4, hasCollection: true, orbit: { streak: 1, longest: 9 } },
  },
];

describe("getAchievementProgress", () => {
  // Прогресс 100% ⇔ сервер открыл бы достижение: полоса не может стоять полной у закрытой медали
  for (const c of cases) {
    it(`совпадает с правилами открытия: ${c.name}`, () => {
      const unlocked = new Set(checkAndUnlockAchievements(c.profile, c.cards, c.options));
      for (const a of ALL_ACHIEVEMENTS) {
        if (SESSION_ONLY.has(a.id)) continue;
        const full = getAchievementProgress(a, c.profile, c.cards, c.options).percentage >= 100;
        expect([a.id, full]).toEqual([a.id, unlocked.has(a.id)]);
      }
    });
  }

  it("орбиты подряд: копится нынешняя серия, а открывает рекорд", () => {
    const of = (id: AchievementType, orbit: { streak: number; longest: number }) => {
      const { current, target } = getAchievementProgress(getAchievement(id)!, { stats: {} }, 0, { orbit });
      return `${current}/${target}`;
    };
    expect(of(AchievementType.ORBITS_4, { streak: 1, longest: 3 })).toBe("1/4");
    expect(of(AchievementType.ORBITS_4, { streak: 0, longest: 4 })).toBe("4/4");
    expect(of(AchievementType.ORBITS_52, { streak: 12, longest: 12 })).toBe("12/52");
  });

  it("медаль за 50 слов считает переданные начатые слова, а не все слова наборов", () => {
    const a = ALL_ACHIEVEMENTS.find((x) => x.id === AchievementType.CARDS_50)!;
    expect(getAchievementProgress(a, { stats: {} }, 12).current).toBe(12);
  });

  it("первый набор засчитан, даже если в нём ничего не начато", () => {
    const a = ALL_ACHIEVEMENTS.find((x) => x.id === AchievementType.FIRST_COLLECTION)!;
    expect(getAchievementProgress(a, { stats: {} }, 0, { hasCollection: true }).percentage).toBe(100);
  });
});

describe("прежние медали за дни подряд", () => {
  it("видны только тем, у кого есть, и имя со значком у них прежние", () => {
    expect(achievementsFor([])).toEqual(ALL_ACHIEVEMENTS);
    const mine = achievementsFor([AchievementType.STREAK_7]).filter((a) => !ALL_ACHIEVEMENTS.includes(a));
    expect(mine.map((a) => a.id)).toEqual([AchievementType.STREAK_7]);
    expect(getAchievement(AchievementType.STREAK_7)?.icon).toBe("💪");
  });

  it("ни одна не осталась среди нынешних, а орбитных шесть", () => {
    for (const r of RETIRED_ACHIEVEMENTS) expect(ALL_ACHIEVEMENTS.some((a) => a.id === r.id)).toBe(false);
    expect(ORBIT_MEDALS.map(([, n]) => n)).toEqual([2, 4, 8, 12, 26, 52]);
  });
});
