# Firestore

Устройство базы и что в нём не так — [[11-database]]. Кто что считает — [[Сервер и прогресс]].

- `users/{uid}` — профиль. Клиент правит только свои не-серверные поля (имя, фото, курсы, папки, настройки…).
  Серверные поля перечислены в `firestore.rules` (`serverOwnedFields`, `progressionFields`). **Новое поле, которое
  считает сервер, — добавить туда и расширить `firestore.rules.emu.test.ts`.**
- `users/{uid}/collections/{id}` — наборы с карточками и данными SRS, чтение и запись — владелец. С 0.5.8 карточки —
  картой `cards: { "<id>": { …карточка, pos } }`, порядок — по `pos`. Читает оба вида один помощник `cardsOf`
  (`server/core/cards.ts`). Пишет клиент только изменения: `noteCollectionChanges` → `saveCollectionChanges`
  (`src/utils/storage.ts`, разница двух версий в этой вкладке — `src/utils/setChanges.ts`), каждая карточка своим полем
  `cards.<id>`. Набор-массив из прежних версий переводится в карту при первой записи (целиком). Новый набор,
  готовый, по ссылке и восстановление из копии пишутся целиком. Почему так — [[11-database]].
- `users/{uid}/sessions/{id}` — журнал тренировок, пишет только сервер; владелец читает и удаляет.
- `users/{uid}/push/{id}` — push-подписки устройств (id = хэш адреса), только сервер; клиентов не пускает общее правило.
- `users/{uid}/exams/{id}` — экзамены уровней ([[15-words-tab]], С6): `course`, `level`, `levels`, `status`
  (`open` → `passed` / `failed` / `expired`), `startedAt`, `expiresAt`, `questions` с правильными ответами (`correct` —
  номер варианта, `accepted` — допустимые слова), после сдачи `answers`, `correct`, `total`, `percent`, `finishedAt`.
  Только сервер, своего правила нет намеренно: клиент не должен прочесть ответы. Удаляет `/api/account-cleanup`.
  Открытые ищутся запросом по одному полю `status` — составной индекс не нужен.
- В профиле `courseLevels: { nb: { level: "a2", at } }` (подтверждённый уровень, только растёт) и
  `examRetryAt: { nb: Timestamp }` (раньше экзамен курса не начать) — только сервер. Они в `progressionFields`, а не
  только в `serverOwnedFields`: так их нельзя вписать и при создании профиля.
- `usernames/{name}` — реестр уникальных имён, занимается в транзакции (`claimUsername`). С 0.5.8 при регистрации имя
  не создаётся: профиль — простой записью (`getUserProfile`), реестр — для старых аккаунтов и будущих соцфункций.
- `dailyGame/{date}/scores/{uid}` — таблица игры дня; функция спрятана флагом.
- `adminLog/{id}` — кто кого смотрел в админ-панели. Только сервер.
- `sharedSets/{id}` — реестр ссылок `{ ownerUid, collectionId, createdAt }`. Только сервер.
- `adminStats/{id}` — счётчики для админ-панели (`adminStats/trials.deleted`, `adminStats/unverified.deleted`, пишет
  уборка). Только сервер.
- `rateLimits/{uid}` — дневные счётчики на пользователя (сообщения в поддержку). Только сервер.

Индекс для «сессий за 7 дней» в админ-панели — collection-group в `firestore.indexes.json`
(`firebase deploy --only firestore:indexes`). Правила разворачивает пользователь — [[Выкладка]].
