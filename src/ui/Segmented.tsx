import { useId, type ReactNode } from "react";
import { motion } from "framer-motion";
import { PILL_SPRING } from "../design/motion";
import { cx } from "./cx";

// Переключатель вкладок: пилюля выбранной вкладки переезжает под новую, а не перескакивает.
// Не влезает по ширине (длинные языки, 360 px) — прокручивается вбок. fill — во всю ширину равными колонками
// (панель инструментов: иконка над короткой подписью), тогда ничего не прокручивается
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  fill,
  className,
}: {
  value: T;
  options: readonly { id: T; label: ReactNode }[];
  onChange: (id: T) => void;
  label: string;
  fill?: boolean;
  className?: string;
}) {
  const pill = useId();
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cx(
        "gap-1 bg-inset p-1",
        fill ? "grid w-full auto-cols-fr grid-flow-col rounded-3xl" : "flex w-fit max-w-full overflow-x-auto rounded-full [scrollbar-width:none]",
        className,
      )}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.id)}
            className={cx(
              "relative font-semibold transition-colors",
              fill ? "min-w-0 rounded-2xl px-1 py-2 text-xs sm:text-sm" : "shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm",
              on ? "text-fg" : "text-muted hover:text-fg",
            )}
          >
            {on && <motion.span layoutId={pill} transition={PILL_SPRING} className={cx("absolute inset-0 bg-surface shadow-sm", fill ? "rounded-2xl" : "rounded-full")} />}
            <span className={cx("relative", fill && "grid min-w-0 justify-items-center gap-1 break-words hyphens-auto")}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
