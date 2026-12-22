// Литовский — свой файл сборки: грузится, только когда выбран этот язык (docs/specs/09-lithuanian.md).
// Переведён целиком, кроме совета дня (home.tips) и ежедневной игры (game) — обе скрыты флагами, как у de/es/fr/pt-BR, —
// Записи «Что нового» у всех языков английские. Любую строку без перевода fillFrom берёт из английского.
// Гид «О Kolo» грузится отдельно (pages/guide/guideContent.ts) и до своего перевода показывается по-английски
import { englishVersions, partial } from '../base';
import common from '../lt/common.json';
import auth from '../lt/auth.json';
import landing from '../lt/auth/landing.json';
import updates from '../lt/other/updates.json';
import home from '../lt/home.json';
import words from '../lt/words/words.json';
import profile from '../lt/profile.json';
import rewards from '../lt/rewards.json';
import other from '../lt/other/other.json';
import settings from '../lt/other/settings.json';
import explore from '../lt/other/explore.json';
import legal from '../lt/legal.json';
import error from '../lt/error.json';

const pack = partial({ ...common, auth, landing, updates: englishVersions(updates), home, words, profile, rewards, other, settings, explore, legal, error });

export default pack;
