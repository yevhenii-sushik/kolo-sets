import { useCallback, useEffect, useRef } from "react";

// Уход с тренировки любым способом — крестик, «назад», жест, ссылка. Начатое засчитывается здесь, в одном месте, а не
// на каждой кнопке (docs/specs/06-audit-fixes.md, шаг 11).
// report отправляет тренировку и отвечает, отправил ли; зовётся из последнего показанного состояния. Отправляем один
// раз: кнопка «Выйти» зовёт leave() до перехода (если «назад» ведёт на другой документ, размонтирования не будет),
// остальное ловит размонтирование. В StrictMode оно случается и сразу после старта, но ответов ещё нет.
// onClose — засчитать и при закрытии страницы: для режимов, которые нельзя продолжить с места (тест, Блиц). Тем, что
// продолжаются после перезагрузки, это не нужно: иначе сделанное посчиталось бы дважды
export function useOnLeave(report: () => boolean, { onClose = false }: { onClose?: boolean } = {}) {
  const ref = useRef(report);
  ref.current = report;
  const sent = useRef(false);

  const leave = useCallback(() => {
    if (!sent.current && ref.current()) sent.current = true;
  }, []);

  useEffect(() => {
    // persisted — страница замерла в кэше браузера и может ожить с того же места
    const onHide = (e: PageTransitionEvent) => onClose && !e.persisted && leave();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      leave();
    };
  }, [leave, onClose]);

  return leave;
}
