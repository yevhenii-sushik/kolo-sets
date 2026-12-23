import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Шрифты бренда раздаются с нашего сервера (latin, latin-ext, cyrillic — по unicode-range).
// Onest — из своего файла: без знака ударения, его рисует Nunito (src/design/fonts.css)
import "./design/fonts.css";
import "@fontsource-variable/nunito";
import "./index.css";
import App from "./App.tsx";
import { setupServiceWorker } from "./utils/registerServiceWorker";
import { APP_TITLE } from "./utils/pageMeta";
import { initSounds } from "./utils/sounds";
import { installBrowserGuards } from "./utils/browserGuards";
import { loadStartLanguage } from "./locales";

setupServiceWorker();
initSounds();
installBrowserGuards();
// Длинный заголовок index.html — для поиска и превью ссылок; во вкладке приложения — «Kolo»
document.title = APP_TITLE;

// Первый кадр — сразу на языке человека: файл языка грузится, пока видна заставка из index.html
// (шаг 18, docs/specs/09-lithuanian.md). Английский в основном файле и ничего не ждёт
loadStartLanguage().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
