import { useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router-dom";

// Плавность переходов (docs/specs/08-profile-orbit-motion.md → «Плавность»)

// Страница макета проявляется со сдвигом на несколько пикселей (animate-page-in, tokens.css). Старая страница своего
// ухода не ждёт: роутер держит её, пока грузится код новой, а потом новая просто проявляется — без задержки
export function AnimatedOutlet() {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="animate-page-in">
      <Outlet />
    </div>
  );
}

// Новая страница открывается сверху, «Назад» возвращает туда, где была прокрутка. Смена одних параметров адреса
// (вкладка ?tab=…) прокрутку не трогает. Прокрутку запоминаем по записи истории, пока страница открыта
export function ScrollRestorer() {
  const location = useLocation();
  const type = useNavigationType();
  const positions = useRef(new Map<string, number>());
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
        if (currentKey.current === key) positions.current.set(key, window.scrollY);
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
    const saved = type === "POP" ? positions.current.get(location.key) : undefined;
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
