// Французский — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, кроме совета дня (home.tips) и ежедневной игры (game): обе скрыты флагами и не переводятся
// (docs/roadmap.md, 2026-11-27). Их, как и любую новую строку без перевода, fillFrom берёт из английского
import { partial, versionsFrom } from '../base';
import common from '../fr/common.json';
import auth from '../fr/auth.json';
import landing from '../fr/auth/landing.json';
import updates from '../fr/other/updates.json';
import home from '../fr/home.json';
import words from '../fr/words/words.json';
import profile from '../fr/profile.json';
import rewards from '../fr/rewards.json';
import other from '../fr/other/other.json';
import settings from '../fr/other/settings.json';
import explore from '../fr/other/explore.json';
import legal from '../fr/legal.json';
import error from '../fr/error.json';

const pack = partial({ ...common, auth, landing, updates: versionsFrom(updates), home, words, profile, rewards, other, settings, explore, legal, error });

export default pack;
