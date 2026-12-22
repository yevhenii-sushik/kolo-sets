# CLAUDE.md

Kolo Sets: a PWA for learning words in any language with spaced repetition (SM-2, marketed as **Perigee**), plus a game layer of weekly orbits, XP, capsules and collectible items. Live at https://kolo.dakuta.dev (team Dakuta).

## Where knowledge lives

`docs/` is an Obsidian vault of short notes. **Start with `docs/Сейчас.md`** (what is in progress, what waits for the user, what is next). `docs/Карта.md` lists every note. Open only the note you need; read big specs (`docs/specs/06-audit-fixes.md`, `perigee.md`) by headings (`grep -n "^#"`) and line ranges, never whole.

- `docs/Устройство/*`: how the app works (server, Firestore, client, first run, ready-made sets, trial, shared sets, prefs and push, admin, UI languages, design system, deploy, stack).
- `docs/Решения.md`: user decisions by date. `docs/Выпуски.md`: versions and release rules. `docs/specs/`: one spec per stage. `docs/roadmap.md`: stages and principles.
- `README.md` is out of date; trust the code and `docs/`.

Keep the vault current: at the end of a step update `docs/Сейчас.md` (short: move done things to `Выпуски.md`); a new user decision goes to `Решения.md` with its date; new knowledge goes to the matching `Устройство` note, not here. Notes are in Russian and link with `[[note name]]`.

## Commands

```bash
npm run dev           # Vite on :5173; /api is proxied to production (kolo.dakuta.dev)
KOLO_API_TARGET=https://<branch>--dakuta-kolo.netlify.app npm run dev   # proxy /api to a branch preview
npm test              # vitest: unit tests (*.test.ts) only
npx vitest run server/core/loot.test.ts   # a single file
npm run test:emu      # *.emu.test.ts against Firebase Auth + Firestore emulators (needs Java)
npm run check:design  # design-system lint (also runs first in build)
npm run build         # check-design → tsc -b (app) → tsc -p tsconfig.server.json → vite build
npx tsc -b            # app type-check only
```

No working lint step (ESLint is not installed); `npm run build` is the full gate. Netlify functions do not run locally: in `npm run dev` every `/api` call goes to the deployed functions, and previews and production both use the **production** Firebase project.

## Rules that must not be broken

- **Server-authoritative progress.** The browser owns cards, SRS, sets, folders and courses; every reward or score is computed on the server. A new server-computed field goes into `firestore.rules` (`serverOwnedFields` / `progressionFields`) and `firestore.rules.emu.test.ts`.
- `/api/*` routing lives in `public/_redirects` (above `/*`), not `netlify.toml`.
- Files shared with the server (`src/types.ts`, `src/utils/srs.ts`, `src/prefs/learning.ts` and the rest listed in `docs/Устройство/Сервер и прогресс.md`) stay free of browser and Firebase-client imports at module level.
- **Every new or changed UI string ships in all 4 languages at once** (en, ru, no, lt; de, es, fr, pt-BR, uk are paused since 2026-12-22), the About guide included. What's new and legal documents are English only. English is the schema (`Translations = typeof en`). Product copy uses informal «ты», legal texts «вы». Never write «start free».
- **Design system «Orbita»** is enforced at build: read `src/design/README.md` before UI work; tokens only, no hex or Tailwind palette, no arbitrary sizes; use the `src/ui` kit. After a UI change run the `live-check` skill before committing.
- Rewards come only from practice; nothing random is ever sold. Social features are parked (branch `feature/social`).
- Legal text changes: English only (`src/locales/en/legal-docs.json`) and a new `LEGAL.version` (`src/pages/legal/legalInfo.ts`).
- A new release number needs the user's word unless it is in the «Версии» table of `docs/specs/06-audit-fixes.md`. Internal-only work (admin panel) gets no version.
- Write a spec in `docs/specs/` before starting a new stage.

## Conventions

- Code comments are in **Russian** and explain *why*, often pointing to a spec. Match that.
- Commit messages are in English and describe the user-visible outcome, with a bullet body when needed. Stage only your own files.
- Before committing: `npm test`, `npm run build`; `npm run test:emu` when rules change.
- Push, deploy and fast-forwarding `main` (`git push origin <branch>:main`) **only when the user asks**. Firestore rules are deployed by the user. Details: `docs/Устройство/Выкладка.md`.
