// Календарь орбит (docs/specs/08-profile-orbit-motion.md → «Страница орбиты»): неделя за неделей от первой
// тренировки, не больше года. Итоги прошлых недель — от сервера (orbitWeeks); недели до того, как сервер начал их
// записывать, показываем честно — только днями из истории учёбы, без «замкнута» (цель тех недель неизвестна)
import { weekOf, WEEKS_KEPT, type WeekResult } from "../../server/core/orbit";
import { addDays } from "../../server/core/time";

export interface CalendarWeek {
  week: string; // понедельник
  kind: "current" | "exact" | "early";
  goal: number; // у ранних недель — 7: кольцо из всех дней недели
  done: number; // засчитанных дней
  days: string[]; // дни с занятиями из истории — для подробностей недели
  closed: boolean;
  shield?: boolean;
  repaired?: boolean;
}

export function orbitCalendar(input: {
  current: { week: string; goal: number; days: string[]; closed: boolean };
  results: readonly WeekResult[];
  history: readonly { date: string; sessions: number }[];
}): CalendarWeek[] {
  const { current, results, history } = input;
  const daysByWeek = new Map<string, string[]>();
  for (const d of history) {
    if (!(d.sessions > 0) || typeof d.date !== "string") continue;
    const w = weekOf(d.date);
    daysByWeek.set(w, [...(daysByWeek.get(w) ?? []), d.date]);
  }
  const byWeek = new Map(results.map((r) => [r.week, r]));
  const firsts = [...daysByWeek.keys(), ...byWeek.keys()].filter((w) => w < current.week).sort();
  const earliest = addDays(current.week, -(WEEKS_KEPT - 1) * 7);
  const start = firsts.length > 0 && firsts[0] > earliest ? firsts[0] : firsts.length > 0 ? earliest : current.week;

  const out: CalendarWeek[] = [];
  for (let w = start; w <= current.week; w = addDays(w, 7)) {
    const days = [...new Set(daysByWeek.get(w) ?? [])].sort();
    if (w === current.week) {
      out.push({ week: w, kind: "current", goal: current.goal, done: current.days.length, days: [...current.days].sort(), closed: current.closed });
      continue;
    }
    const r = byWeek.get(w);
    out.push(
      r
        ? { week: w, kind: "exact", goal: r.goal, done: r.days, days, closed: r.closed, shield: !!r.shield, repaired: !!r.repaired }
        : { week: w, kind: "early", goal: 7, done: days.length, days, closed: false },
    );
  }
  return out;
}

// По месяцам (по понедельнику недели), новые сверху — ряд колец на месяц
export function byMonth(weeks: readonly CalendarWeek[]): { month: string; weeks: CalendarWeek[] }[] {
  const months = new Map<string, CalendarWeek[]>();
  for (const w of weeks) {
    const m = w.week.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), w]);
  }
  return [...months.entries()].reverse().map(([month, list]) => ({ month, weeks: list }));
}
