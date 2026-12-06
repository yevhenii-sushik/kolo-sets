// Украинский — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, поэтому собирается без подстановки из английского
import type { Translations } from '../base';
import common from '../uk/common.json';
import auth from '../uk/auth.json';
import landing from '../uk/auth/landing.json';
import updates from '../uk/other/updates.json';
import home from '../uk/home.json';
import words from '../uk/words/words.json';
import profile from '../uk/profile.json';
import rewards from '../uk/rewards.json';
import other from '../uk/other/other.json';
import settings from '../uk/other/settings.json';
import explore from '../uk/other/explore.json';
import game from '../uk/game.json';
import legal from '../uk/legal.json';
import error from '../uk/error.json';

const pack: Translations = {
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

export default pack;
