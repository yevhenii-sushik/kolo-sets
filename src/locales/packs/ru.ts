// Русский — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, поэтому собирается без подстановки из английского; записи «Что нового» — английские
import { englishVersions, type Translations } from '../base';
import common from '../ru/common.json';
import auth from '../ru/auth.json';
import landing from '../ru/auth/landing.json';
import updates from '../ru/other/updates.json';
import home from '../ru/home.json';
import words from '../ru/words/words.json';
import profile from '../ru/profile.json';
import rewards from '../ru/rewards.json';
import other from '../ru/other/other.json';
import settings from '../ru/other/settings.json';
import explore from '../ru/other/explore.json';
import game from '../ru/game.json';
import legal from '../ru/legal.json';
import error from '../ru/error.json';

const pack: Translations = {
  ...common,
  auth,
  landing,
  updates: englishVersions(updates),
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

export default pack;
