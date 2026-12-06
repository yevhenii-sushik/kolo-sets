// Бразильский португальский — свой файл сборки: грузится, только когда выбран этот язык (шаг 18, docs/specs/09-lithuanian.md).
// Переведён целиком, кроме совета дня (home.tips) и ежедневной игры (game): обе скрыты флагами и не переводятся
// (docs/roadmap.md, 2026-11-27). Их, как и любую новую строку без перевода, fillFrom берёт из английского
import { partial, versionsFrom } from '../base';
import common from '../pt-BR/common.json';
import auth from '../pt-BR/auth.json';
import landing from '../pt-BR/auth/landing.json';
import updates from '../pt-BR/other/updates.json';
import home from '../pt-BR/home.json';
import words from '../pt-BR/words/words.json';
import profile from '../pt-BR/profile.json';
import rewards from '../pt-BR/rewards.json';
import other from '../pt-BR/other/other.json';
import settings from '../pt-BR/other/settings.json';
import explore from '../pt-BR/other/explore.json';
import legal from '../pt-BR/legal.json';
import error from '../pt-BR/error.json';

const pack = partial({ ...common, auth, landing, updates: versionsFrom(updates), home, words, profile, rewards, other, settings, explore, legal, error });

export default pack;
