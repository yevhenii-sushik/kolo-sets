// Английский — в основном файле приложения: он задаёт набор строк (Translations = typeof en) и подставляется
// вместо всего, чего нет в переводе. Остальные языки — каждый в своём файле сборки, packs/<язык>.ts
// (шаг 18, docs/specs/09-lithuanian.md)
import common from './en/common.json';
import auth from './en/auth.json';
import landing from './en/auth/landing.json';
import updates from './en/other/updates.json';
import home from './en/home.json';
import words from './en/words/words.json';
import profile from './en/profile.json';
import rewards from './en/rewards.json';
import other from './en/other/other.json';
import settings from './en/other/settings.json';
import explore from './en/other/explore.json';
import game from './en/game.json';
import legal from './en/legal.json';
import error from './en/error.json';
import { DeepPartial, fillFrom } from './fillFrom';

export const en = {
  ...common,
  auth,
  landing,
  updates,
  home,
  words,
  profile,
  rewards,
  other,
  settings,
  explore,
  game,
  legal,
  error,
};

export type Translations = typeof en;

// Язык переведён не целиком: недостающее по ключу берётся из английского
export const partial = (parts: DeepPartial<Translations>): Translations => fillFrom(en, parts);

// Массивы fillFrom берёт целиком, а записи «Что нового» переводятся по одной, начиная с новой версии.
// Поэтому список версий собирается по номеру: переведённая запись заменяет английскую, остальные —
// английские, пока до них не дойдёт перевод (docs/roadmap.md, 0.4.1)
type Updates = Translations['updates'];
export const versionsFrom = (part: Omit<Updates, 'versions'> & { versions: Updates['versions'] }): Updates => ({
  ...part,
  versions: updates.versions.map((v) => part.versions.find((p) => p.number === v.number) ?? v),
});
