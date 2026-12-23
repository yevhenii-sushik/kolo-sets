import { useEffect, useRef } from "react";
import { cx } from "./cx";

// Знак Kolo «Орбита»: кольцо и спутник — слово уходит на орбиту и возвращается, когда его пора повторить.
// Геометрия в квадрате 100×100: кольцо R 42 / r 26, спутник r 10 на средней линии под углом −45°,
// вокруг него вырез r 15. Те же фигуры — в public/favicon.svg и PNG-иконках приложения.
export const MARK_RING =
  "M87.85 31.81A42 42 0 1 1 68.19 12.15A15 15 0 0 0 59.05 25.62A26 26 0 1 0 74.38 40.95A15 15 0 0 0 87.85 31.81Z";
export const MARK_DOT = { cx: 74.04, cy: 25.96, r: 10 };

// brand — на обычном фоне; inverse — на bg-fg (инверсные блоки); night — на bg-brand-night,
// который тёмный в обеих темах (подвал сайта); mono — один цвет от текста вокруг (на оранжевом)
type LogoTone = "brand" | "inverse" | "night" | "mono";

const RING: Record<LogoTone, string> = {
  brand: "fill-accent",
  inverse: "fill-accent",
  night: "fill-brand-orange",
  mono: "fill-current",
};
const DOT: Record<LogoTone, string> = { brand: "fill-fg", inverse: "fill-on-inverse", night: "fill-white", mono: "fill-current" };
const TEXT: Record<LogoTone, string> = { brand: "text-fg", inverse: "text-on-inverse", night: "text-white", mono: "" };

// Спутник делает оборот при наведении на ближайший родитель с классом group (обычно ссылка на главную),
// иначе на сам логотип. Оборот всегда доходит до конца и только вперёд: переход по group-hover при уходе
// курсора крутил спутник обратно, а орбита в обе стороны не ходит. Новое наведение во время оборота
// его не перезапускает. Только мышь и перо: на касание это сразу переход по ссылке
function useOrbitOnHover() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const mark = ref.current;
    const target = mark?.closest(".group") ?? mark;
    if (!mark || !target) return;
    let turn: Animation | null = null;
    const spin = (e: Event) => {
      if ((e as PointerEvent).pointerType === "touch") return;
      if (turn?.playState === "running" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      turn = mark.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
        duration: 700,
        easing: "ease-in-out",
      });
    };
    target.addEventListener("pointerenter", spin);
    return () => target.removeEventListener("pointerenter", spin);
  }, []);
  return ref;
}

export function LogoMark({
  size = 32,
  tone = "brand",
  label,
  className,
}: {
  size?: number;
  tone?: LogoTone;
  label?: string; // только если знак стоит один, без надписи и подписанной ссылки
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="7 7 86 86"
      className={cx("shrink-0", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d={MARK_RING} className={RING[tone]} />
      <circle {...MARK_DOT} className={DOT[tone]} />
    </svg>
  );
}

const SIZES = {
  sm: { mark: 22, text: "text-base", gap: "gap-2" },
  md: { mark: 30, text: "text-xl", gap: "gap-2.5" },
  lg: { mark: 44, text: "text-3xl", gap: "gap-3" },
};

// Логотип: знак + «kolo». В заголовках страниц и превью — «Kolo» (src/design/README.md → «Название»).
export function Logo({ size = "md", tone = "brand", className }: { size?: keyof typeof SIZES; tone?: LogoTone; className?: string }) {
  const s = SIZES[size];
  const orbit = useOrbitOnHover();
  return (
    <span
      className={cx(
        "inline-flex items-center font-display font-extrabold tracking-tight leading-none whitespace-nowrap",
        s.gap,
        s.text,
        TEXT[tone],
        className,
      )}
    >
      <span ref={orbit} className="flex shrink-0">
        <LogoMark size={s.mark} tone={tone} />
      </span>
      kolo
    </span>
  );
}

// Знак Perigee «Апсида» — движок повторений, а не приложение, поэтому у него свой силуэт: никаких колец.
// Крылья — тяжёлая дуга перигея: толще всего у вершины, где спутник летит быстрее всего, к концам сходятся в иглу.
// Точка под вершиной — ученик, к которому слово подходит ближе всего. Квадрат 100×100, вершина в (50, 66).
const PERIGEE_WINGS = "M10 14C30 40 44 58 50 66C56 58 70 40 90 14C70 30 58 38 50 40C42 38 30 30 10 14Z";
// Меньше 24 px точка крупнее, иначе она теряется рядом с крыльями
const perigeeDot = (size: number) => ({ cx: 50, cy: 82, r: size < 24 ? 12 : 10 });

const PERIGEE_INK: Record<LogoTone, string> = { brand: "text-fg", inverse: "text-on-inverse", night: "text-white", mono: "" };

export function PerigeeMark({
  size = 32,
  tone = "brand",
  label,
  className,
}: {
  size?: number;
  tone?: LogoTone;
  label?: string; // только если знак стоит один, без надписи рядом
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="7 9 86 86"
      className={cx("shrink-0", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {/* Обводка того же цвета скругляет иглы и вершину */}
      <path
        d={PERIGEE_WINGS}
        fill="currentColor"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinejoin="round"
        className={PERIGEE_INK[tone]}
      />
      <circle {...perigeeDot(size)} className={RING[tone]} />
    </svg>
  );
}

// Иконка приложения: знак на ночном квадрате — как на домашнем экране. Цвета не зависят от темы.
export function AppIcon({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={cx("shrink-0", className)}>
      <rect width="100" height="100" rx="22.4" className="fill-brand-night" />
      <g transform="translate(15.5 15.5) scale(0.69)">
        <path d={MARK_RING} className="fill-brand-orange" />
        <circle {...MARK_DOT} className="fill-white" />
      </g>
    </svg>
  );
}
