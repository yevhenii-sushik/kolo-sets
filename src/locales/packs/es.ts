// Испанский — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, кроме совета дня (home.tips) и ежедневной игры (game): обе скрыты флагами и не переводятся
// (docs/roadmap.md, 2026-11-27). Их, как и любую новую строку без перевода, fillFrom берёт из английского
import { partial, versionsFrom } from '../base';
import common from '../es/common.json';
import auth from '../es/auth.json';
import landing from '../es/auth/landing.json';
import updates from '../es/other/updates.json';
import home from '../es/home.json';
import words from '../es/words/words.json';
import profile from '../es/profile.json';
import rewards from '../es/rewards.json';
import other from '../es/other/other.json';
import settings from '../es/other/settings.json';
import explore from '../es/other/explore.json';
import legal from '../es/legal.json';
import error from '../es/error.json';

const pack = partial({ ...common, auth, landing, updates: versionsFrom(updates), home, words, profile, rewards, other, settings, explore, legal, error });

export default pack;
