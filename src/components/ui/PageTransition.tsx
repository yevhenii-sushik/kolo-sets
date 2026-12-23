import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useLocation, useNavigationType, useOutlet } from "react-router-dom";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { DUR, EASE } from "../../design/motion";

// Плавность переходов (docs/specs/08-profile-orbit-motion.md → «Плавность»)

// Прокрутка по записям истории — общая для ScrollRestorer и перехода: уходящей странице нужно знать, куда сейчас
// прыгнет прокрутка, чтобы остаться на месте, пока растворяется
const positions = new Map<string, number>();
const targetScroll = (key: string, pop: boolean) => (pop ? (positions.get(key) ?? 0) : 0);

interface Motion {
  dir: 1 | -1; // 1 — вглубь (новая страница), -1 — «назад»
  shift: number; // насколько сдвинуть уходящую страницу, чтобы прыжок прокрутки её не дёрнул
}

// Вкладки: старая растворяется поверх новой, новая чуть поднимается — пустого кадра между ними нет
const TABS: Variants = {
  enter: { opacity: 0, y: 8 },
  center: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE } },
  exit: ({ shift }: Motion) => ({
    opacity: 0,
    y: [shift, shift],
    pointerEvents: "none",
    transition: { opacity: { duration: DUR.fast, ease: EASE }, y: { duration: 0 } },
  }),
};

// Подстраницы: вглубь — новая въезжает справа, старая уходит влево; «назад» — наоборот. Сдвиг небольшой:
// движение читается, но не тянется
const STACK: Variants = {
  enter: ({ dir }: Motion) => ({ opacity: 0, x: 28 * dir }),
  center: { opacity: 1, x: 0, transition: { duration: 0.26, ease: EASE } },
  exit: ({ dir, shift }: Motion) => ({
    opacity: 0,
    x: -28 * dir,
    y: [shift, shift],
    pointerEvents: "none",
    transition: { duration: DUR.fast + 0.03, ease: EASE, y: { duration: 0 } },
  }),
};

// Страница макета с переходом. Уходящая остаётся на экране, пока растворяется (popLayout: она встаёт поверх, а новая
// сразу занимает место) — так нет ни вспышки пустого фона, ни ожидания. Ключ — путь: смена ?tab=… не анимируется
export function AnimatedOutlet({ kind }: { kind: "tabs" | "stack" }) {
  const location = useLocation();
  const type = useNavigationType();
  const outlet = useOutlet();
  const pop = type === "POP";
  // Считаем до того, как ScrollRestorer прокрутит страницу: window.scrollY — ещё прокрутка уходящей
  const custom = useMemo<Motion>(
    () => ({ dir: pop ? -1 : 1, shift: targetScroll(location.key, pop) - window.scrollY }),
    [location.pathname], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    // overflow-x-clip: въезд сбоку не даёт боковой прокрутки и, в отличие от hidden, не ломает sticky внутри страниц.
    // Край обрезки — не край содержимого, а край <main>: обёртка заходит в поля макета (-mx) и возвращает их (px),
    // те же, что у <main> в MainLayout и NavLayout. Иначе по краю содержимого резалось всё, что чуть выходит за него, —
    // рубашки колоды при наведении, тени карточек
    <div className="relative -mx-5 overflow-x-clip px-5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <AnimatePresence mode="popLayout" custom={custom}>
        <motion.div
          key={location.pathname}
          custom={custom}
          variants={kind === "stack" ? STACK : TABS}
          initial="enter"
          animate="center"
          exit="exit"
        >
          {outlet}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// Новая страница открывается сверху, «Назад» возвращает туда, где была прокрутка. Смена одних параметров адреса
// (вкладка ?tab=…) прокрутку не трогает. Прокрутку запоминаем по записи истории, пока страница открыта
export function ScrollRestorer() {
  const location = useLocation();
  const type = useNavigationType();
  const prevPath = useRef(location.pathname);
  // Какая запись истории на экране. Обработчик прокрутки прошлой страницы может сработать уже после перехода
  // (на scrollTo(0, 0) новой) — и записал бы ей ноль
  const currentKey = useRef(location.key);

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  }, []);

  useEffect(() => {
    const key = location.key;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (currentKey.current === key) positions.set(key, window.scrollY);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [location.key]);

  useLayoutEffect(() => {
    currentKey.current = location.key;
    const samePage = prevPath.current === location.pathname;
    prevPath.current = location.pathname;
    const saved = type === "POP" ? positions.get(location.key) : undefined;
    if (saved === undefined) {
      if (!samePage) window.scrollTo(0, 0);
      return;
    }
    // Страница может ещё догружаться (данные, картинки) — пробуем несколько кадров, пока высоты не хватит
    let tries = 0;
    let raf = 0;
    const go = () => {
      window.scrollTo(0, saved);
      if (Math.abs(window.scrollY - saved) > 2 && tries++ < 30) raf = requestAnimationFrame(go);
    };
    go();
    return () => cancelAnimationFrame(raf);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
