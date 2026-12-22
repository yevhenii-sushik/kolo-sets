// Норвежский — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, поэтому собирается без подстановки из английского; записи «Что нового» — английские
import { englishVersions, type Translations } from '../base';
import common from '../no/common.json';
import auth from '../no/auth.json';
import landing from '../no/auth/landing.json';
import updates from '../no/other/updates.json';
import home from '../no/home.json';
import words from '../no/words/words.json';
import profile from '../no/profile.json';
import rewards from '../no/rewards.json';
import other from '../no/other/other.json';
import settings from '../no/other/settings.json';
import explore from '../no/other/explore.json';
import game from '../no/game.json';
import legal from '../no/legal.json';
import error from '../no/error.json';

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
