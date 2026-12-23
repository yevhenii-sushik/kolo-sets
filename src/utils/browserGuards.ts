// Kolo ведёт себя как приложение, а не как страница: без масштаба и без меню браузера по правой кнопке.
// Выделение и долгое нажатие в iOS — в src/index.css, переводчик браузера — в index.html.

// Поля ввода и помеченное select-text — там меню нужно: вставить, проверить орфографию, скопировать
const KEEPS_MENU = 'input, textarea, [contenteditable]:not([contenteditable="false"]), .select-text';

export function installBrowserGuards() {
  // Щипок в iOS Safari: user-scalable=no он не слушает с iOS 10, а gesture-события отменить можно
  for (const type of ["gesturestart", "gesturechange"]) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }
  // Щипок на тачпаде (Chrome, Edge, Firefox) приходит колесом с Ctrl. Cmd/Ctrl + «+» не трогаем:
  // кому мелко, тот увеличит страницу с клавиатуры
  document.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { passive: false });

  // Меню браузера по правой кнопке — только на проде (и превью): на dev-сервере оно нужно для DevTools.
  // Только preventDefault, без stopPropagation: свои меню (колода набора) получают событие как раньше
  if (import.meta.env.PROD) {
    document.addEventListener("contextmenu", (e) => {
      if (e.target instanceof Element && e.target.closest(KEEPS_MENU)) return;
      e.preventDefault();
    });
  }
}
