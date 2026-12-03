import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { useI18n } from "../../contexts/I18nContext";
import { byShelf, shelfGroup, type ShelfGroup } from "../../progression/medalShelf";
import { Badge, Card, Heading, Modal, cx } from "../../ui";

// Награды в профиле (docs/specs/08-profile-orbit-motion.md → «Страница под карточкой»): полка круглых значков по
// группам, «почти получено» и грамота с печатью по тапу. В коде они остались медалями (achievements, loot.medals)

export interface MedalProgress {
  current: number;
  target: number;
  percentage: number;
}

export interface ShelfMedal {
  id: string;
  icon: ReactNode; // эмодзи достижения или значок памятной награды
  name: string;
  description: string;
  unlocked: boolean;
  progress?: MedalProgress;
  group?: ShelfGroup;
}

// Цвет группы: полка читается по цветам, а не стеной одинаковых плашек. Только смысловые токены — они сами
// переключаются в тёмной теме. Памятные — «золото», орбиты — «космос»
type Tone = "accent" | "info" | "success" | "warning" | "special";

const TONES: Record<Tone, { soft: string; text: string; border: string; stroke: string; fill: string; fillSoft: string }> = {
  accent: {
    soft: "bg-accent-soft",
    text: "text-accent-ink",
    border: "border-accent/40",
    stroke: "stroke-accent",
    fill: "fill-accent",
    fillSoft: "fill-accent-soft",
  },
  info: { soft: "bg-info-soft", text: "text-info", border: "border-info/40", stroke: "stroke-info", fill: "fill-info", fillSoft: "fill-info-soft" },
  success: {
    soft: "bg-success-soft",
    text: "text-success",
    border: "border-success/40",
    stroke: "stroke-success",
    fill: "fill-success",
    fillSoft: "fill-success-soft",
  },
  warning: {
    soft: "bg-warning-soft",
    text: "text-warning",
    border: "border-warning/40",
    stroke: "stroke-warning",
    fill: "fill-warning",
    fillSoft: "fill-warning-soft",
  },
  special: {
    soft: "bg-special-soft",
    text: "text-special",
    border: "border-special/40",
    stroke: "stroke-special",
    fill: "fill-special",
    fillSoft: "fill-special-soft",
  },
};

const GROUP_TONE: Record<ShelfGroup, Tone> = {
  keepsakes: "warning",
  start: "accent",
  orbits: "info",
  words: "success",
  training: "warning",
  quiz: "special",
  special: "accent",
};

const toneOf = (m: ShelfMedal) => TONES[GROUP_TONE[m.group ?? shelfGroup(m.id)]];
const progressOf = (m: ShelfMedal) => (!m.unlocked && m.progress && m.progress.target > 1 ? m.progress : null);

// Кольцо прогресса вокруг значка — тем же цветом, что у группы
function Arc({ value, className }: { value: number; className: string }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 h-full w-full -rotate-90">
      <circle cx="50" cy="50" r={r} fill="none" strokeWidth="5" className="stroke-track" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(1, value / 100))}
        className={className}
      />
    </svg>
  );
}

// Медальон: полученный — цветной круг с ободком, закрытый — серый силуэт, у начатого — дуга прогресса
function Medallion({ medal, className }: { medal: ShelfMedal; className?: string }) {
  const tone = toneOf(medal);
  const progress = progressOf(medal);
  return (
    <span
      className={cx(
        "relative grid aspect-square place-items-center rounded-full",
        medal.unlocked ? cx(tone.soft, tone.text, "border-2", tone.border) : "bg-inset text-faint",
        className,
      )}
    >
      {progress && <Arc value={progress.percentage} className={tone.stroke} />}
      <span aria-hidden className={cx("leading-none", !medal.unlocked && "opacity-35 grayscale")}>
        {medal.icon}
      </span>
    </span>
  );
}

// Печать грамоты: зубчатый круг цвета группы с лентами снизу; закрытая — серая
const STAR = (() => {
  const points = 24;
  const d: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 47 : 42;
    const a = (Math.PI * i) / points;
    d.push(`${(50 + r * Math.sin(a)).toFixed(2)},${(50 - r * Math.cos(a)).toFixed(2)}`);
  }
  return `M${d.join("L")}Z`;
})();

function Seal({ medal }: { medal: ShelfMedal }) {
  const tone = toneOf(medal);
  const on = medal.unlocked;
  return (
    <span className="relative grid h-28 w-28 place-items-center">
      <svg viewBox="0 0 100 116" aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
        <path d="M33 70 L22 112 L34 104 L42 114 L50 76 Z" className={on ? tone.fill : "fill-track"} opacity="0.75" />
        <path d="M67 70 L78 112 L66 104 L58 114 L50 76 Z" className={on ? tone.fill : "fill-track"} opacity="0.75" />
        <path d={STAR} className={on ? tone.fill : "fill-track"} />
        <circle cx="50" cy="50" r="36" className={on ? tone.fillSoft : "fill-inset"} />
        <circle cx="50" cy="50" r="31" fill="none" strokeWidth="1.5" strokeDasharray="3 3" className={on ? tone.stroke : "stroke-line"} />
      </svg>
      <span aria-hidden className={cx("relative -mt-4 text-4xl leading-none", tone.text, !on && "opacity-35 grayscale")}>
        {medal.icon}
      </span>
    </span>
  );
}

// Грамота: рамка «бумаги», название, за что, кому вручена — и печать, которая ставится при открытии
export function MedalSheet({ medal, owner, onClose }: { medal: ShelfMedal | null; owner: string; onClose: () => void }) {
  const { t } = useI18n();
  const s = t.profile.shelf;
  const progress = medal ? progressOf(medal) : null;
  const tone = medal ? toneOf(medal) : TONES.accent;
  return (
    <Modal open={!!medal} onClose={onClose} size="sm">
      {medal && (
        <div className="mt-6 rounded-3xl border border-line bg-bg p-2">
          <div className={cx("grid justify-items-center gap-3 rounded-2xl border border-dashed px-5 pb-6 pt-5 text-center", medal.unlocked ? tone.border : "border-line")}>
            {medal.unlocked ? (
              <motion.span
                initial={{ opacity: 0, scale: 1.5, rotate: -24 }}
                animate={{ opacity: 1, scale: 1, rotate: -8 }}
                transition={{ type: "spring", stiffness: 420, damping: 22, delay: 0.12 }}
              >
                <Seal medal={medal} />
              </motion.span>
            ) : (
              <Seal medal={medal} />
            )}
            <p className={cx("text-xs font-semibold uppercase tracking-[0.2em]", medal.unlocked ? tone.text : "text-faint")}>
              {medal.unlocked ? s.certificate : s.locked}
            </p>
            <Heading size={2} as="h2" className="font-display">
              {medal.name}
            </Heading>
            <p className="text-muted">{medal.description}</p>
            {medal.unlocked ? (
              <p className="mt-1 w-full border-t border-line pt-3 text-sm text-faint">
                {s.awardedTo.split("{name}")[0]}
                <span className="font-semibold text-fg">{owner}</span>
                {s.awardedTo.split("{name}")[1]}
              </p>
            ) : (
              progress && (
                <div className="mt-1 grid w-full gap-2">
                  <div className="h-2 overflow-hidden rounded-full bg-track">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${progress.percentage}%` }} />
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-faint">
                    {progress.current} / {progress.target}
                  </p>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

// «Почти получено»: две-три награды, до которых ближе всего, — цель на ближайшие тренировки
export function NearMedals({ items, onOpen }: { items: ShelfMedal[]; onOpen: (m: ShelfMedal) => void }) {
  const { t } = useI18n();
  if (items.length === 0) return null;
  return (
    <Card padding="lg" className="grid content-start gap-4">
      <Heading size={4} as="h2">
        {t.profile.shelf.near}
      </Heading>
      <ul className="grid gap-1">
        {items.map((m) => {
          const tone = toneOf(m);
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => onOpen(m)}
                className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-4 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-inset/60"
              >
                <Medallion medal={m} className="w-14 shrink-0 text-2xl" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate font-semibold text-fg">{m.name}</span>
                  <span className="truncate text-sm text-muted">{m.description}</span>
                </span>
                <span className={cx("shrink-0 font-display text-lg font-extrabold tabular-nums", tone.text)}>
                  {m.progress?.current}
                  <span className="text-sm font-semibold text-faint">/{m.progress?.target}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// Полка: все награды сразу, по группам, круглыми значками — помещается в экран, а не в десять
export function MedalShelf({ medals, onOpen }: { medals: ShelfMedal[]; onOpen: (m: ShelfMedal) => void }) {
  const { t } = useI18n();
  const s = t.profile.shelf;
  const got = medals.filter((m) => m.unlocked).length;
  return (
    <Card padding="lg" className="grid content-start gap-5">
      <div className="flex items-center justify-between gap-3">
        <Heading size={4} as="h2">
          {s.title}
        </Heading>
        <Badge tone="accent" className="tabular-nums">
          {got} / {medals.length}
        </Badge>
      </div>
      {byShelf(medals).map(({ group, items }) => {
        const tone = TONES[GROUP_TONE[group]];
        const done = items.filter((m) => m.unlocked).length;
        return (
          <section key={group} className="grid gap-2.5" aria-label={s.groups[group]}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-muted">
              <span aria-hidden className={cx("h-2 w-2 rounded-full", tone.soft, "border-2", tone.border)} />
              {s.groups[group]}
              <span className="ml-auto text-xs tabular-nums text-faint">
                {done}/{items.length}
              </span>
            </h3>
            <ul className="grid grid-cols-5 gap-2.5 sm:grid-cols-7 lg:grid-cols-6">
              {items.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(m)}
                    aria-label={m.name}
                    className="block w-full rounded-full transition-transform duration-150 ease-out hover:scale-105 active:scale-95"
                  >
                    <Medallion medal={m} className="w-full text-2xl sm:text-3xl" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}
