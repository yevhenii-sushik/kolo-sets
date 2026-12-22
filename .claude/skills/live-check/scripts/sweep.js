// Прогон страниц по языкам, ширинам и темам: возвращает только проблемы, скриншоты кладёт в shots/.
// Запуск: playwright-cli run-code --filename=sweep.js (из временной папки, не из репозитория).
async page => {
  const BASE = 'http://localhost:5173';
  const PATHS = ['/welcome'];
  const LANGS = ['en', 'ru', 'no', 'lt']; // de, es, fr, pt-BR, uk на паузе с 2026-12-22
  const WIDTHS = [360, 1280];
  const THEMES = ['light', 'dark'];
  const PAUSE = 2500; // страницам после входа нужно 5000–12000: Firestore отвечает не сразу

  const problems = [];
  let shots = 0;
  let current = '';
  page.on('pageerror', e => problems.push({ at: current, error: e.message }));

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  for (const path of PATHS) for (const lang of LANGS) for (const width of WIDTHS) for (const theme of THEMES) {
    current = `${path} ${lang} ${width} ${theme}`;
    await page.evaluate(([l, t]) => {
      localStorage.setItem('appLanguage', l);
      localStorage.setItem('language_cards_theme', t);
      localStorage.setItem('kolo_cookie_consent', JSON.stringify({ version: 1, analytics: false, decidedAt: new Date().toISOString() }));
    }, [lang, theme]);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(PAUSE);

    const state = await page.evaluate(() => ({
      path: location.pathname,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dark: document.documentElement.classList.contains('dark'),
    }));
    if (state.over > 0) problems.push({ at: current, sidewaysScroll: state.over });
    if (state.path !== path.split('?')[0]) problems.push({ at: current, redirectedTo: state.path });
    if (state.dark !== (theme === 'dark')) problems.push({ at: current, themeNotApplied: theme });

    await page.screenshot({ path: `shots/${path.replace(/[^a-z0-9]+/gi, '_')}-${lang}-${width}-${theme}.png` });
    shots++;
  }
  return { problems, shots };
}
