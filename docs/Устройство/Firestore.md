# Firestore

Устройство базы и что в нём не так — [[11-database]]. Кто что считает — [[Сервер и прогресс]].

- `users/{uid}` — профиль. Клиент правит только свои не-серверные поля (имя, фото, курсы, папки, настройки…).
  Серверные поля перечислены в `firestore.rules` (`serverOwnedFields`, `progressionFields`). **Новое поле, которое
  считает сервер, — добавить туда и расширить `firestore.rules.emu.test.ts`.**
- `users/{uid}/collections/{id}` — наборы с карточками и данными SRS, чтение и запись — владелец.
- `users/{uid}/sessions/{id}` — журнал тренировок, пишет только сервер; владелец читает и удаляет.
- `users/{uid}/push/{id}` — push-подписки устройств (id = хэш адреса), только сервер; клиентов не пускает общее правило.
- `usernames/{name}` — реестр уникальных имён, занимается в транзакции (`claimUsername`).
- `dailyGame/{date}/scores/{uid}` — таблица игры дня; функция спрятана флагом.
- `adminLog/{id}` — кто кого смотрел в админ-панели. Только сервер.
- `sharedSets/{id}` — реестр ссылок `{ ownerUid, collectionId, createdAt }`. Только сервер.
- `adminStats/{id}` — счётчики для админ-панели (`adminStats/trials.deleted`, `adminStats/unverified.deleted`, пишет
  уборка). Только сервер.
- `rateLimits/{uid}` — дневные счётчики на пользователя (сообщения в поддержку). Только сервер.

Индекс для «сессий за 7 дней» в админ-панели — collection-group в `firestore.indexes.json`
(`firebase deploy --only firestore:indexes`). Правила разворачивает пользователь — [[Выкладка]].
