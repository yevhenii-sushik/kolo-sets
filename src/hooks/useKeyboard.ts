import { useEffect, useState } from "react";

// Экранная клавиатура телефона. iOS (особенно в установленном приложении) не прячет под неё fixed-элементы у низа
// экрана: нижнее меню и панель «Отмена / Сохранить» повисали посреди экрана, оторванные от низа. Поэтому, пока
// клавиатура открыта, меню убираем, а панель ставим вплотную над клавиатурой.
// Браузер не говорит прямо, открыта ли клавиатура; на сенсорном экране она открыта, пока в фокусе текстовое поле

const NOT_TEXT = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

function isTextField(el: Element | null): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !el.readOnly && !el.disabled && !NOT_TEXT.has(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const touch = window.matchMedia("(pointer: coarse)");
    const update = () => setOpen(touch.matches && isTextField(document.activeElement));
    // focusout приходит раньше, чем фокус перейдёт в соседнее поле: без паузы меню мигало бы между полями
    let timer = 0;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 0);
    };
    update();
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return open;
}

// Верх клавиатуры в координатах fixed-элементов (низ видимой области), пока она открыта; иначе null.
// Считаем от верха видимой области, а не от низа окна: в iOS высота окна при открытой клавиатуре врёт
export function useKeyboardTop(): number | null {
  const open = useKeyboardOpen();
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const update = () => setTop(Math.round(vv.offsetTop + vv.height));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [open]);
  return open ? top : null;
}
