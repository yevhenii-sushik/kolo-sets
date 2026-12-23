import { cx } from "../../ui";

const BOX = {
  md: "h-4 w-5",
  lg: "h-6 w-8",
};

// Флаг-эмодзи в строке списка. У языка без флага (эсперанто; русский — решение 2026-12-23, без российского флага)
// на его месте буквы кода в плашке того же размера, чтобы подписи в списке стояли ровно
export default function FlagMark({
  flag,
  code,
  size = "md",
  className,
}: {
  flag?: string;
  code: string;
  size?: keyof typeof BOX;
  className?: string;
}) {
  if (flag) {
    return (
      <span aria-hidden className={cx("leading-none", className)}>
        {flag}
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cx(
        "inline-grid shrink-0 place-items-center rounded-lg bg-inset font-display text-2xs font-extrabold uppercase leading-none text-muted",
        BOX[size],
      )}
    >
      {code.slice(0, 2)}
    </span>
  );
}
