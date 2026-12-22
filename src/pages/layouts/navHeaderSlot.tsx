import { createContext, ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

// Место в шапке NavLayout справа от «назад», куда страница может поставить свой «заголовок экрана».
// Страница набора ставит сюда название и кнопки, когда большой заголовок ушёл вверх: раньше это была
// отдельная полоса под шапкой — две шапки одна над другой (docs/specs/15-words-tab.md, 1.2)
export const NavHeaderSlotContext = createContext<HTMLElement | null>(null);

// Содержимое — в шапку через портал: события и контексты страницы остаются при нём.
// Вне NavLayout места нет — ничего не рисуем
export function NavHeaderPortal({ children }: { children: ReactNode }) {
  const slot = useContext(NavHeaderSlotContext);
  return slot ? createPortal(children, slot) : null;
}
