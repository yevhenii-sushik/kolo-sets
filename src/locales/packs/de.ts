// Немецкий — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, кроме совета дня (home.tips) и ежедневной игры (game): обе скрыты флагами и не переводятся
// (docs/roadmap.md, 2026-11-27). Их, как и любую новую строку без перевода, fillFrom берёт из английского
import { partial, versionsFrom } from '../base';
import common from '../de/common.json';
import auth from '../de/auth.json';
import landing from '../de/auth/landing.json';
import updates from '../de/other/updates.json';
import home from '../de/home.json';
import words from '../de/words/words.json';
import profile from '../de/profile.json';
import rewards from '../de/rewards.json';
import other from '../de/other/other.json';
import settings from '../de/other/settings.json';
import explore from '../de/other/explore.json';
import game from '../de/game.json';
import legal from '../de/legal.json';
import error from '../de/error.json';

const pack = partial({ ...common, auth, landing, updates: versionsFrom(updates), home, words, profile, rewards, other, settings, explore, game, legal, error });

export default pack;
