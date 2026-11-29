import { describe, expect, it } from "vitest";
import { Card, Collection, KnowledgeLevel } from "../types";
import { initialSRS, memoryStrength, toDate, updateSRSData } from "../utils/srs";
import { DEFAULT_PACE, PACE_MAX, PACE_MIN, SESSIONS_SHOWN, forecastSession, knowledge, secondsPerWord } from "./forecast";
import { NEW_PER_SESSION, SESSION_CARDS } from "./plan";

const now = new Date(2026, 10, 12, 12);
const daysAgo = (n: number) => new Date(2026, 10, 12 - n, 12);

let seq = 0;
const card = (over: Partial<Card["srsData"]> = {}): Card => {
  seq += 1;
  return {
    id: `c${seq}`,
    word: `w${seq}`,
    translation: `t${seq}`,
    explanation: "",
    example: "",
    partOfSpeech: "",
    createdAt: daysAgo(30),
    srsData: { easinessFactor: 2.5, interval: 0, repetitions: 0, nextReview: daysAgo(30), ...over },
  };
};
const due = () => card({ interval: 6, repetitions: 2, nextReview: daysAgo(1), lastReviewed: daysAgo(7) });
const later = (interval: number) => card({ interval, repetitions: 3, nextReview: daysAgo(-3), lastReviewed: daysAgo(1) });
const many = (n: number, make: () => Card) => Array.from({ length: n }, make);
const set = (cards: Card[], id = "s1"): Collection => ({ id, name: id, language: "nb-NO", cards, createdAt: daysAgo(40) });
const day = (date: string, cardsStudied: number, perCard: number) => ({ date, cardsStudied, timeSpent: cardsStudied * perCard });

describe("темп", () => {
  it("без истории и по дням с парой карточек — среднее", () => {
    expect(secondsPerWord([])).toBe(DEFAULT_PACE);
    expect(secondsPerWord([day("2026-11-10", 3, 20)])).toBe(DEFAULT_PACE);
    expect(secondsPerWord([{ date: "2026-11-10" }])).toBe(DEFAULT_PACE);
  });

  it("медиана: один день с забытой вкладкой прогноз не меняет", () => {
    const history = [day("2026-11-08", 20, 11), day("2026-11-09", 20, 12), day("2026-11-10", 20, 600)];
    expect(secondsPerWord(history)).toBe(12);
    expect(secondsPerWord(history.slice(0, 2))).toBe(11.5);
  });

  it("в пределах: блицы не обещают сессию за минуту, забытый экран — за полчаса", () => {
    expect(secondsPerWord([day("2026-11-10", 60, 2)])).toBe(PACE_MIN);
    expect(secondsPerWord([day("2026-11-10", 20, 600)])).toBe(PACE_MAX);
  });

  it("считает последние 14 дней с занятиями, порядок истории не важен", () => {
    const old = Array.from({ length: 20 }, (_, i) => day(`2026-09-${String(i + 1).padStart(2, "0")}`, 20, 24));
    const recent = Array.from({ length: 14 }, (_, i) => day(`2026-10-${String(i + 1).padStart(2, "0")}`, 20, 10));
    expect(secondsPerWord([...recent, ...old])).toBe(10);
  });
});

describe("прогноз сессии", () => {
  it("20 слов при обычном темпе — около 5 минут, одна сессия до чистого расписания", () => {
    expect(forecastSession([set(many(20, due))], [], now)).toEqual({ due: 20, fresh: 0, minutes: 5, sessions: 1 });
  });

  it("гора: минут столько же, сколько у одной сессии, и видно, что сессий много", () => {
    const f = forecastSession([set(many(312, due))], [], now);
    expect(f.minutes).toBe(5);
    expect(f.due).toBe(312);
    expect(f.sessions).toBe(Math.ceil(312 / SESSION_CARDS));
    expect(f.sessions).toBeGreaterThan(SESSIONS_SHOWN);
  });

  it("слова к повторению — из всех наборов курса", () => {
    expect(forecastSession([set(many(15, due)), set(many(10, due), "s2")], [], now)).toMatchObject({ due: 25, sessions: 2 });
  });

  it("новые слова — только те, что войдут в сессию; темп новых ограничивает", () => {
    expect(forecastSession([set(many(300, () => card()))], [], now)).toMatchObject({ due: 0, fresh: NEW_PER_SESSION, sessions: 0 });
    expect(forecastSession([set(many(300, () => card()))], [], now, 5).fresh).toBe(5);
  });

  it("свой темп меняет минуты; меньше минуты не бывает", () => {
    const slow = [day("2026-11-10", 20, 24)];
    expect(forecastSession([set(many(20, due))], slow, now).minutes).toBe(8);
    expect(forecastSession([set([due()])], [], now).minutes).toBe(1);
  });

  it("нечего учить — ни слов, ни сессий", () => {
    expect(forecastSession([set([later(20)])], [], now)).toMatchObject({ due: 0, fresh: 0, sessions: 0 });
  });
});

describe("знания", () => {
  it("в работе и крепкие не пересекаются; «держатся неделю» — крепнут и крепкие", () => {
    expect(knowledge([set([card(), later(3), later(6)]), set([later(7), later(29), later(30), later(120)], "s2")])).toEqual({
      working: 4,
      strong: 2,
      held: 4,
    });
    expect(knowledge([])).toEqual({ working: 0, strong: 0, held: 0 });
  });

  // Почему вехи — по «держатся неделю», а не по крепким: проверяем сам расчёт, на котором стоит решение
  it("без ошибок слово держится неделю к 8-му дню, а крепкое — не раньше 23-го", () => {
    const dayOf = (levels: KnowledgeLevel[], strength: number) => {
      const t0 = new Date(2026, 0, 1, 12);
      let at = t0;
      let c = { ...card(), srsData: initialSRS(t0) };
      for (let i = 0; i < 10; i++) {
        c = updateSRSData(c, levels[Math.min(i, levels.length - 1)], at);
        if (memoryStrength(c) >= strength) return Math.round((at.getTime() - t0.getTime()) / 86_400_000);
        at = toDate(c.srsData.nextReview)!;
      }
      return Infinity;
    };
    const { REMEMBER, KNOW } = KnowledgeLevel;
    for (const levels of [[REMEMBER], [REMEMBER, KNOW], [KNOW]]) {
      expect(dayOf(levels, 2)).toBeLessThanOrEqual(8);
      expect(dayOf(levels, 3)).toBeGreaterThanOrEqual(23);
    }
  });
});
