---
name: live-check
description: Check Kolo changes for real before calling them done. Use after any UI change (component, page, styles, texts), before committing it, and whenever the user asks to check that everything is OK («проверь», «всё ли ок», «посмотри вживую»), to look at the running app, or to check a trial, first run, offline, push or production. Reviews the changed files, then drives the app in a headless browser.
allowed-tools: Bash(npx --no-install playwright-cli *)
---

# Live check

This repository is public. Never write accounts, passwords, tokens or user data into this folder; they belong in
memory (`live-check-playwright`) or stay with the user.

## After a UI change

1. **Rules.** `npm run check:design`, and `npx tsc -b`. Run `npm test` if logic changed.
2. **Review the changed files only.** Read `src/design/README.md`, then go through the `web-design-guidelines` skill if
   it is installed. Orbita wins over any general guideline that contradicts it.
3. **Look.** Run the sweep below on every changed page, then open the screenshots and look at them: both themes,
   360 and 1280 px, plus the states you touched (empty, loading, error, long text).
4. **Texts.** A new or changed string is in all 4 active languages (en, ru, no, lt; the rest are paused since 2026-12-22). Lithuanian and Norwegian are the longest: check them
   at 360 px.
5. **Report** what was checked and what was not. Fix what you broke; only mention what was broken before.

Do not judge Kolo screens with `design-taste-frontend` or its gate. It is made for marketing sites (one section per
screen, photographs, shader moments) and reports normal app screens as failures. It runs only when the user types its
name, and even then tokens, sizes and components stay Orbita's.

## Browser

Use `npx --no-install playwright-cli` (if missing: `npx -y @playwright/cli`). Run it from the scratchpad, because it
writes `.playwright-cli/` into the current folder; call the binary by its absolute path,
`<repo>/node_modules/.bin/playwright-cli`. Set your own `PLAYWRIGHT_CLI_SESSION`: parallel sessions share the default
one. `close` it when done, and never use `close-all` or `kill-all`.

A dev server is usually already running on http://localhost:5173 (it may belong to the user): reuse it, never kill it.
If there is none, start `npm run dev` in the background and stop it afterwards.

Sweep: copy `scripts/sweep.js` to the scratchpad, set `PATHS` at the top, then

    playwright-cli open http://localhost:5173/
    playwright-cli run-code --filename=sweep.js

It walks languages, widths and themes, returns only the problems (sideways scroll, page errors, a redirect away from
the asked page), and saves the screenshots to `shots/`. An empty `problems` list is not a pass: look at the screenshots.

## Things that cost time before

- Signed-in pages never reach `networkidle` (Firestore keeps a channel open). Use `domcontentloaded` and a pause of
  5–12 s; production settings can take about 10 s.
- `npm run dev` sends `/api` to **production** functions and data: delete everything you create. New server code is
  visible only after a deploy, or with `KOLO_API_TARGET=<preview>` (a preview itself cannot sign in, so use localhost).
- Keys: `appLanguage`, `language_cards_theme` (`light` / `dark`), `kolo_cookie_consent`
  (`{version: 1, analytics: false, decidedAt}`; preset it, the banner covers submit buttons).
- First run and trial need no password: a fresh profile, «Try without signing up» on the landing, then `/start`. Delete
  the trial afterwards: `/other/settings` → leave trial mode → delete and sign out.
- Set cards are a stretched link, so `locator.click()` on the card text is refused: tap by coordinates. The ⋮ menu opens
  upward over the text, and with it open the middle of the «N words» line is Delete.
- Offline: `ctx.setOffline(true)`, then move only by links inside the app, not `page.goto`.
- Time travel (locked account, day change): `page.clock.install({ time })` before navigation.
- Signed-in and signed-out headers differ: check both.
- Push needs a built app (`npm run build`, `npx vite preview`) and real Chrome, headed: no service worker in dev, and
  Playwright's Chromium cannot subscribe.
- Never send the support form or a mistake report on production: it posts to the team's chat.
- Each run writes to a new screenshot folder: removing files by a glob in the scratchpad is blocked.
- Delete a throwaway email account within 5 minutes of signing in, or keep its password in an env var: Firebase
  refuses to delete an older sign-in (`auth/requires-recent-login`). The app then wipes the data but keeps the
  sign-in, and without the password you cannot sign in again to finish.
- Another session editing files reloads the shared dev server's pages (HMR), which resets multi-step flows such as
  `/start`. Run your own server with `server.hmr: false` and `server.watch.ignored: ["**/*"]` on another port
  (restart it to pick up your edits). The sign-in is per origin: copy the IndexedDB `firebaseLocalStorageDb` record.
