import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Share2, Shield, Target, Wrench } from "lucide-react";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { localDateKey } from "../../utils/progress";
import { DUR, tween } from "../../design/motion";
import { byMonth, orbitCalendar, type CalendarWeek } from "../../progression/orbitCalendar";
import ActivityCalendar from "../../components/ActivityCalendar";
import { OrbitRing } from "../../components/progress/OrbitRing";
import { RepairLine, Shields, WeekDays, WeekStatus } from "../../components/progress/WeekOrbit";
import { OrbitGoalModal } from "../../components/progress/OrbitGoalModal";
import { openOrbitShare } from "../../components/progress/ShareOrbitModal";
import { Button, Card, Heading, Loading, Skeleton, Text, cx, useReveal } from "../../ui";

// Страница орбиты (docs/specs/08-profile-orbit-motion.md → «Страница орбиты»): эта неделя крупно, итоги серии,
// календарь орбит по неделям и календарь дней. Открывается из окошка орбиты в шапке и из профиля; вкладки в меню нет,
// поэтому макет — NavLayout со стрелкой «назад»
export default function OrbitPage() {
  const { t, language } = useI18n();
  const o = t.orbit;
  const pg = o.page;
  const po = t.profile.orbit;
  const locale = getLanguageInfo(language).htmlLang;
  const { progression, profile, profileLoading } = useData();
  const [goalOpen, setGoalOpen] = useState(false);
  const orbit = progression?.orbit;
  const reveal = useReveal(!orbit);
  const history = useMemo(() => (Array.isArray(profile?.studyHistory) ? profile.studyHistory : []), [profile?.studyHistory]);

  const weeks = useMemo(
    () =>
      orbit
        ? orbitCalendar({
            current: { week: orbit.week, goal: orbit.goal, days: orbit.days, closed: orbit.closed },
            // Копия прогресса с прошлой версии могла прийти без итогов недель
            results: progression?.weeks ?? [],
            history,
          })
        : [],
    [orbit, progression?.weeks, history],
  );
  const [picked, setPicked] = useState<string | null>(null);
  const selected = weeks.find((w) => w.week === picked) ?? weeks[weeks.length - 1];

  const header = (
    <header className="grid gap-1">
      <Heading size={1}>{pg.title}</Heading>
      <Text tone="muted">{pg.subtitle}</Text>
    </header>
  );

  if (!orbit) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:gap-5">
        {header}
        {profileLoading && (
          <Loading label={t.loading}>
            <div className="grid gap-4 sm:gap-5">
              <Skeleton tone="surface" className="h-80 rounded-4xl" />
              <Skeleton tone="surface" className="h-64 rounded-4xl" />
            </div>
          </Loading>
        )}
      </div>
    );
  }

  const daysOf = o.daysOf.replace("{done}", String(Math.min(orbit.days.length, orbit.goal))).replace("{goal}", String(orbit.goal));

  return (
    <div className={cx("grid grid-cols-1 gap-4 sm:gap-5", reveal)}>
      {header}

      {/* ── Эта неделя ── */}
      <Card padding="lg" className="grid grid-cols-1 gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <OrbitRing goal={orbit.goal} done={orbit.days.length} closed={orbit.closed} size={72} />
            <div>
              <p className="text-sm text-muted">{pg.thisWeek}</p>
              <p className="font-display text-2xl font-extrabold text-fg">{daysOf}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">
              {po.goal}: <span className="font-semibold text-fg">{plural(locale, orbit.goal, o.goal.perWeek)}</span>
            </span>
            <Button variant="secondary" size="sm" iconLeft={<Target size={15} />} onClick={() => setGoalOpen(true)}>
              {po.change}
            </Button>
          </div>
        </div>
        <WeekDays orbit={orbit} />
        <RepairLine orbit={orbit} />
        <WeekStatus orbit={orbit} />
        {orbit.nextGoal !== undefined && (
          <p className="text-sm text-faint">{po.next.replace("{value}", plural(locale, orbit.nextGoal, o.goal.perWeek))}</p>
        )}
      </Card>

      {/* ── Итоги серии ── */}
      <Card padding="lg" className="grid grid-cols-1 gap-5">
        {/* Число сверху, подпись под ним: подписи разной длины (и на двух строках) не сбивают ряд */}
        <dl className="grid grid-cols-3 gap-4">
          <div className="flex flex-col-reverse justify-end gap-1">
            <dt className="text-sm leading-snug text-muted">{plural(locale, orbit.streak, po.inRow)}</dt>
            <dd className="font-display text-3xl font-extrabold tabular-nums text-fg">{orbit.streak}</dd>
          </div>
          <div className="flex flex-col-reverse justify-end gap-1">
            <dt className="text-sm leading-snug text-muted">{po.record}</dt>
            <dd className="font-display text-3xl font-extrabold tabular-nums text-fg">{orbit.longest}</dd>
          </div>
          <div className="flex flex-col-reverse justify-end gap-1">
            <dt className="text-sm leading-snug text-muted">{po.shields}</dt>
            <dd className="flex h-9 items-center">
              <Shields count={orbit.shields} label={po.shields} />
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="max-w-md text-sm leading-relaxed text-muted">{o.shieldsHint}</p>
          <Button variant="soft" size="sm" iconLeft={<Share2 size={15} />} onClick={openOrbitShare}>
            {o.share.action}
          </Button>
        </div>
      </Card>

      {/* ── Календарь орбит: ряд колец на месяц, новые сверху; под ним — дни выбранной недели ── */}
      <Card padding="lg" className="grid grid-cols-1 gap-5">
        <div className="grid gap-1">
          <Heading size={3} as="h2">
            {pg.calendar}
          </Heading>
          <p className="text-sm text-muted">{pg.calendarHint}</p>
        </div>

        <ol className="grid gap-2.5">
          {byMonth(weeks).map(({ month, weeks: list }) => (
            <li key={month} className="grid grid-cols-[5.5rem_1fr] items-center gap-2">
              <MonthLabel month={month} />
              <div className="flex flex-wrap gap-1.5">
                {list.map((w) => (
                  <WeekButton key={w.week} week={w} on={w.week === selected?.week} onClick={() => setPicked(w.week)} />
                ))}
              </div>
            </li>
          ))}
        </ol>

        <AnimatePresence mode="wait" initial={false}>
          {selected && (
            <motion.div
              key={selected.week}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tween(DUR.fast)}
            >
              <WeekDetails week={selected} />
            </motion.div>
          )}
        </AnimatePresence>

        <ul className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4 text-xs text-muted">
          <li className="flex items-center gap-1.5">
            <OrbitRing goal={3} done={3} closed size={18} />
            {pg.legend.closed}
          </li>
          <li className="flex items-center gap-1.5">
            <OrbitRing goal={3} done={1} closed={false} size={18} />
            {pg.legend.open}
          </li>
          <li className="flex items-center gap-1.5">
            <Shield size={14} className="fill-info-soft text-info" aria-hidden />
            {pg.legend.shield}
          </li>
          <li className="flex items-center gap-1.5">
            <Wrench size={14} className="text-accent-ink" aria-hidden />
            {pg.legend.repaired}
          </li>
          {weeks.some((w) => w.kind === "early") && (
            <li className="flex items-center gap-1.5">
              <OrbitRing goal={7} done={3} closed={false} size={18} tone="muted" />
              {pg.legend.early}
            </li>
          )}
        </ul>
      </Card>

      {/* ── Дни занятий (переехал из статистики профиля) ── */}
      <Card padding="lg" className="grid content-start gap-4">
        <Heading size={3} as="h2">
          {pg.activity}
        </Heading>
        <ActivityCalendar studyHistory={history} />
      </Card>

      <OrbitGoalModal open={goalOpen} onClose={() => setGoalOpen(false)} />
    </div>
  );
}

// Месяц словом; год — второй строкой, только если он не текущий
function MonthLabel({ month }: { month: string }) {
  const { language } = useI18n();
  const locale = getLanguageInfo(language).htmlLang;
  const date = new Date(`${month}-01T00:00:00Z`);
  const year = month.slice(0, 4);
  return (
    <span className="grid text-sm font-semibold leading-tight text-faint">
      <span className="first-letter:uppercase">{date.toLocaleDateString(locale, { month: "long", timeZone: "UTC" })}</span>
      {year !== String(new Date().getFullYear()) && <span className="text-xs font-medium">{year}</span>}
    </span>
  );
}

function useWeekRange() {
  const { language } = useI18n();
  const locale = getLanguageInfo(language).htmlLang;
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  return (monday: string) => {
    const start = new Date(`${monday}T00:00:00Z`);
    const end = new Date(start.getTime() + 6 * 86400000);
    return fmt.formatRange(start, end);
  };
}

// Неделя в календаре: кольцо с точками дней; щит и починка — значком на кольце
function WeekButton({ week: w, on, onClick }: { week: CalendarWeek; on: boolean; onClick: () => void }) {
  const range = useWeekRange();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={range(w.week)}
      onClick={onClick}
      className={cx(
        "relative grid h-11 w-11 place-items-center rounded-full transition-colors",
        on ? "bg-accent-soft" : "hover:bg-inset",
        w.kind === "current" && !on && "ring-1 ring-line",
      )}
    >
      <OrbitRing goal={w.goal} done={w.done} closed={w.closed} size={32} tone={w.kind === "early" ? "muted" : "accent"} />
      {w.shield && (
        <span className="absolute -bottom-0.5 -right-0.5 grid h-4.5 w-4.5 place-items-center rounded-full bg-surface">
          <Shield size={12} className="fill-info-soft text-info" aria-hidden />
        </span>
      )}
      {w.repaired && (
        <span className="absolute -bottom-0.5 -left-0.5 grid h-4.5 w-4.5 place-items-center rounded-full bg-surface">
          <Wrench size={11} className="text-accent-ink" aria-hidden />
        </span>
      )}
    </button>
  );
}

// Подробности недели: даты, итог и семь дней
function WeekDetails({ week: w }: { week: CalendarWeek }) {
  const { t, language } = useI18n();
  const pg = t.orbit.page;
  const locale = getLanguageInfo(language).htmlLang;
  const range = useWeekRange();
  const today = localDateKey(new Date());
  const status =
    w.kind === "current"
      ? pg.status.current
      : w.kind === "early"
        ? pg.status.early
        : w.closed
          ? pg.status.closed
          : w.shield
            ? pg.status.shield
            : w.repaired
              ? pg.status.repaired
              : pg.status.open;
  const count =
    w.kind === "early"
      ? plural(locale, w.done, pg.days)
      : t.orbit.daysOf.replace("{done}", String(Math.min(w.done, w.goal))).replace("{goal}", String(w.goal));
  const [y, m, d] = w.week.split("-").map(Number);
  const dayKeys = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
  const fmt = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });

  return (
    <div className="grid gap-3 rounded-3xl bg-inset p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold text-fg">{range(w.week)}</p>
        <p className="text-sm font-semibold tabular-nums text-fg">{count}</p>
      </div>
      <p className="text-sm leading-snug text-muted">{status}</p>
      <ol className="grid grid-cols-7 gap-1">
        {dayKeys.map((day) => {
          const done = w.days.includes(day);
          return (
            <li key={day} className="grid justify-items-center gap-1">
              <span
                aria-hidden
                className={cx("h-6 w-6 rounded-full", done ? "bg-accent" : day > today ? "bg-surface" : "bg-track")}
              />
              <span className="text-2xs font-semibold uppercase text-faint">{fmt.format(new Date(`${day}T00:00:00Z`)).replace(".", "")}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
