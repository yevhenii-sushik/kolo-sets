import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "../../contexts/I18nContext";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { getLanguageInfo } from "../../locales/languages";
import { localDateKey } from "../../utils/progress";
import { lookFrom } from "../../progression/lookSlots";
import type { Progression } from "../../api/progress";
import { AvatarFrame } from "../rewards/AvatarFrame";
import { OrbitScene, type SceneKind } from "../scenes/OrbitScene";
import { ButtonLink, cx } from "../../ui";
import { DUR, tween } from "../../design/motion";

// «Космос» — верх главной (docs/specs/16-home.md, выбор 2026-12-23): ночное небо в обеих темах (bg-brand-night, как
// подвал сайта и иконка приложения), на нём аватар в надетом кольце и приветствие, планета со счётом недели и семь
// дней-спутников по орбите: засчитанные горят оранжевым, сегодня — в кольце. Ниже — что делать сейчас и одна
// большая кнопка; на телефоне она сидит на нижней границе неба. Текст на небе — белый: bg-brand-night не меняется
// с темой, а on-inverse меняется

export interface HeroNow {
  title: string;
  text: string;
  button: string;
  to: string;
  scene: SceneKind;
}

// Звёзды неба: место в процентах, размер, яркость — неподвижные, мерцают только при обычном движении
const STARS = [
  { x: 8, y: 14, s: 2, o: 0.6 },
  { x: 88, y: 9, s: 2, o: 0.5 },
  { x: 93, y: 46, s: 1.5, o: 0.4 },
  { x: 5, y: 58, s: 1.5, o: 0.35 },
  { x: 52, y: 6, s: 1.5, o: 0.3 },
  { x: 78, y: 72, s: 2, o: 0.4 },
  { x: 18, y: 86, s: 1.5, o: 0.3 },
];

export function OrbitHero({ now, nudge, orbit }: { now: HeroNow; nudge: string | null; orbit: Progression["orbit"] | undefined }) {
  const { t } = useI18n();
  const h = t.home;
  const { user } = useAuth();
  const { profile, profileLoading, loot } = useData();
  const look = useMemo(() => lookFrom(loot.equipped), [loot.equipped]);
  // Имя из профиля, а если его там нет (старые аккаунты) — из аккаунта, как в профиле
  const name = (profile?.displayName || user?.displayName || "").split(" ")[0] || (profileLoading ? "…" : h.guest);
  const photo = profile?.photoURL || user?.photoURL || "";

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    const period = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : hour >= 18 && hour < 23 ? "evening" : "night";
    const options = h.greeting[period];
    return options[(hour + new Date().getDate()) % options.length];
  }, [h.greeting]);

  return (
    // Небо — отдельным слоем: кнопка на телефоне выходит за его нижний край, а свечение и звёзды обрезаются по нему
    <section className="relative mb-7 md:mb-0">
      <div aria-hidden className="absolute inset-0 overflow-hidden rounded-4xl bg-brand-night ring-1 ring-white/10">
        <span className="absolute -right-24 -top-28 h-96 w-96 rounded-full bg-accent/25 blur-3xl" />
        <span className="absolute -bottom-40 -left-24 h-80 w-80 rounded-full bg-special/20 blur-3xl" />
        {STARS.map((s, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-white motion-safe:animate-pulse"
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, opacity: s.o, animationDelay: `${i * 0.7}s` }}
          />
        ))}
      </div>

      <div className="relative grid gap-3 px-5 pt-5 sm:gap-6 sm:px-8 sm:pt-8 md:grid-cols-[1fr_auto] md:items-center md:gap-x-10 md:pb-8">
        {/* Кто ты: аватар в надетом кольце со спутниками и приветствие по времени суток */}
        <Link to="/profile" className="inline-flex min-w-0 max-w-full items-center gap-3 justify-self-start rounded-full pr-2 md:col-span-2">
          <AvatarFrame size={56} ring={look.ring} satellites={look.satellites} label={name}>
            <div className="h-full w-full overflow-hidden rounded-full bg-accent-soft">
              {photo ? (
                <img src={photo} alt="" draggable={false} className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center font-display text-xl font-extrabold text-accent-ink">{name.charAt(0).toUpperCase()}</div>
              )}
            </div>
          </AvatarFrame>
          <span className="min-w-0">
            <span className="block truncate text-sm text-white/70">{greeting}</span>
            <span className="block truncate font-display text-3xl font-extrabold leading-tight tracking-tight text-white">{name}</span>
          </span>
        </Link>

        {/* Планета и дни недели. Сервер ещё ни разу не ответил — дней нет («0 из 3» было бы неправдой): сцена по состоянию */}
        <div className="mx-auto w-full max-w-56 sm:max-w-72 md:order-last md:w-80 md:max-w-none">
          {orbit ? <WeekPlanet orbit={orbit} /> : <OrbitScene kind={now.scene} tone="inverse" className="aspect-square w-full" />}
        </div>

        {/* Что делать сейчас: голос Kolo, заголовок, строка и одна кнопка */}
        <div className="grid justify-items-center gap-2 text-center md:justify-items-start md:text-left">
          {nudge && (
            <p className="flex max-w-md items-start gap-2 text-sm font-semibold leading-snug text-white/85">
              <span aria-hidden className="relative mt-1.5 flex h-2 w-2 shrink-0">
                <span className="absolute inset-0 rounded-full bg-accent motion-safe:animate-ping" />
                <span className="relative h-2 w-2 rounded-full bg-accent" />
              </span>
              {nudge}
            </p>
          )}
          <h2 className="text-balance font-display text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">{now.title}</h2>
          <p className="max-w-md text-sm text-white/70 sm:text-base">{now.text}</p>
          {/* На телефоне кнопка во всю ширину и наполовину выходит за небо; на широком — обычная, внутри */}
          <div className="w-full translate-y-7 md:w-auto md:translate-y-0 md:pt-4">
            <ButtonLink
              to={now.to}
              size="lg"
              fullWidth
              iconRight={<ArrowRight size={18} />}
              className="shadow-xl shadow-accent/30 md:w-auto"
            >
              {now.button}
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Планета со счётом недели и семь дней-спутников по орбите (понедельник сверху, по часовой) ──
function weekDays(monday: string): string[] {
  const [y, m, d] = monday.split("-").map(Number);
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}

function WeekPlanet({ orbit }: { orbit: Progression["orbit"] }) {
  const { t, language } = useI18n();
  const reduce = useReducedMotion();
  const locale = getLanguageInfo(language).htmlLang;
  const today = localDateKey(new Date());
  const short = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const done = Math.min(orbit.days.length, orbit.goal);
  const label = `${t.orbit.label}: ${t.orbit.daysOf.replace("{done}", String(done)).replace("{goal}", String(orbit.goal))}`;

  return (
    <Link to="/orbit" aria-label={label} className="group relative block aspect-square w-full">
      {/* Орбита дней и внутренняя — с кометой */}
      <span aria-hidden className="absolute inset-[8%] rounded-full border border-dashed border-white/20" />
      <span aria-hidden className="absolute inset-[24%] rounded-full border border-white/10" />
      {!reduce && (
        <motion.span
          aria-hidden
          className="absolute inset-[24%]"
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 24, ease: "linear" }}
        >
          <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-white shadow-md" />
        </motion.span>
      )}

      {/* Планета со счётом недели */}
      <span aria-hidden className="absolute inset-[30%] rounded-full bg-accent/40 blur-2xl" />
      <span
        aria-hidden
        className={cx(
          "absolute inset-[31%] grid place-items-center rounded-full bg-accent text-center text-on-accent shadow-2xl ring-8 ring-accent/15 transition-transform duration-300 group-hover:scale-105",
          orbit.closed && "ring-success/30",
        )}
      >
        <span>
          <span className="block font-display text-4xl font-extrabold leading-none tabular-nums">
            {done}/{orbit.goal}
          </span>
          <span className="mt-1 block px-2 text-2xs font-bold leading-tight">{t.orbit.label}</span>
        </span>
      </span>

      {/* Дни: понедельник сверху, дальше по часовой */}
      <ol aria-hidden>
        {weekDays(orbit.week).map((day, i) => {
          const a = ((-90 + (360 / 7) * i) * Math.PI) / 180;
          const counted = orbit.days.includes(day);
          const isToday = day === today;
          const date = new Date(`${day}T00:00:00Z`);
          return (
            <motion.li
              key={day}
              title={full.format(date)}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ ...tween(DUR.slow), delay: 0.05 * i }}
              className={cx(
                "absolute grid h-10 w-10 place-items-center rounded-full text-2xs font-bold uppercase",
                counted
                  ? "bg-accent text-on-accent shadow-lg shadow-accent/50"
                  : isToday
                    ? "border-2 border-accent bg-brand-night text-white"
                    : day < today
                      ? "bg-white/5 text-white/35 ring-1 ring-white/10"
                      : "bg-white/10 text-white/70 ring-1 ring-white/15",
              )}
              style={{ left: `calc(${50 + 42 * Math.cos(a)}% - 1.25rem)`, top: `calc(${50 + 42 * Math.sin(a)}% - 1.25rem)` }}
            >
              {short.format(date).replace(".", "").slice(0, 3)}
            </motion.li>
          );
        })}
      </ol>
    </Link>
  );
}
