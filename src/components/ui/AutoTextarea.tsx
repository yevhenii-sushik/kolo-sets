import { useLayoutEffect, useRef, type KeyboardEvent, type MutableRefObject, type Ref, type TextareaHTMLAttributes } from "react";
import { cx } from "../../ui";

// Многострочное поле по высоте текста: начинается с одной строки, как текст, на месте которого стоит, и растёт при
// наборе. Так правят на месте слово в наборе, название набора и черновик нового набора.
// field-sizing: content пока есть не во всех браузерах, поэтому высоту ставим сами
export default function AutoTextarea({
  inputRef,
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { inputRef?: Ref<HTMLTextAreaElement> }) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [rest.value]);
  return (
    <textarea
      rows={1}
      ref={(el) => {
        own.current = el;
        if (typeof inputRef === "function") inputRef(el);
        else if (inputRef) (inputRef as MutableRefObject<HTMLTextAreaElement | null>).current = el;
      }}
      className={cx("block resize-none overflow-hidden", className)}
      {...rest}
    />
  );
}

// Enter в поле названия сохраняет, а не переносит строку (кроме ввода иероглифов и т. п.: там Enter подтверждает
// слово); Escape — отмена
export const nameKeys =
  (onSave: () => void, onCancel?: () => void) => (e: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSave();
    }
    if (e.key === "Escape" && onCancel) {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

// Нажали мимо поля — то же, что «Сохранить», если что-то введено, иначе «Отмена». Уход в другое окно или вкладку
// браузера правку не заканчивает: поле теряет фокус, но document.hasFocus() тогда false
export const blurDecides = (hasText: () => boolean, onSave: () => void, onCancel: () => void) => () => {
  if (!document.hasFocus()) return;
  if (hasText()) onSave();
  else onCancel();
};
