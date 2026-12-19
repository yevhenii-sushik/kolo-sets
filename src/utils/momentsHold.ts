// Праздники (капсула, уровень, орбита, медали) не всплывают посреди тренировки — ждут итогового экрана или выхода
// из тренировки (решение пользователя 2026-11-28, шаг 14 в docs/specs/06-audit-fixes.md). Иначе первое, что
// видит новичок в пробном режиме, — окно «Капсула получена» поверх первой карточки.
import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";

// Экраны тренировок: сессия Perigee и режимы набора (EmptyLayout в App.tsx)
const STUDY = /^\/(learn|collection\/[^/]+\/(flashcards|quiz|speed))\/?$/;
export const isStudyPath = (pathname: string) => STUDY.test(pathname);

// Сколько итоговых экранов открыто сейчас (SessionResult): на итоге тренировка закончена — праздникам можно.
// И сколько окон открыто вообще (Modal из ui и окна со своим затемнением): праздник не ложится поверх окна,
// а ждёт, пока его закроют (шаг 14 в docs/specs/06-audit-fixes.md). Итог тренировки — тоже Modal, поэтому
// «другие окна» = окна минус итоги.
let results = 0;
let dialogs = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

function useCounted(open: boolean, add: (d: number) => void) {
  useEffect(() => {
    if (!open) return;
    add(1);
    emit();
    return () => {
      add(-1);
      emit();
    };
  }, [open, add]);
}

const addResult = (d: number) => {
  results += d;
};
const addDialog = (d: number) => {
  dialogs += d;
};

// Итоговый экран отмечается, пока открыт
export function useResultOpen(open: boolean) {
  useCounted(open, addResult);
}

// Окно отмечается, пока открыто (ui/Modal делает это сам)
export function useDialogOpen(open: boolean) {
  useCounted(open, addDialog);
}

// Чистое правило, отдельно для теста
export function momentsHeld(study: boolean, openResults: number, openDialogs: number): boolean {
  return (study && openResults === 0) || openDialogs > openResults;
}

// true — сейчас идёт тренировка или открыто другое окно, праздники ждут
export function useMomentsHeld(): boolean {
  const { pathname } = useLocation();
  const openResults = useSyncExternalStore(subscribe, () => results);
  const openDialogs = useSyncExternalStore(subscribe, () => dialogs);
  return momentsHeld(isStudyPath(pathname), openResults, openDialogs);
}
