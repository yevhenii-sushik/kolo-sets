import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  FieldPath,
  runTransaction,
  Timestamp,
  writeBatch,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from './config';
import { Card, Collection } from '../types';
import { placeCards, type SetChanges } from '../utils/setChanges';
import { DROPPED_PREF, type LearningPrefs, type PrefKey } from '../prefs/learning';
import { normalizeUsername } from '../utils/username';
import { cardsOf, toCardMap } from '../../server/core/cards';

// Firestore отвергает undefined ('Unsupported field value: undefined').
// Optional-поля (folderId, isFavorite, order) могут прийти как явный undefined
// из spread'ов вида {...col, folderId: undefined} — вырезаем такие ключи.
const stripUndefined = <T extends Record<string, any>>(obj: T): T => {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
};

// Карточка и поля набора в формате Firestore
const cardToFirestore = (card: Card) =>
  stripUndefined({
    ...card,
    createdAt: Timestamp.fromDate(card.createdAt),
    srsData: stripUndefined({
      ...card.srsData,
      nextReview: Timestamp.fromDate(card.srsData.nextReview),
      lastReviewed: card.srsData.lastReviewed
        ? Timestamp.fromDate(card.srsData.lastReviewed)
        : null
    })
  });

const metaToFirestore = (coll: Collection): Record<string, unknown> => {
  const { cards: _cards, ...meta } = coll;
  return stripUndefined({
    ...meta,
    createdAt: Timestamp.fromDate(coll.createdAt),
    lastStudied: coll.lastStudied ? Timestamp.fromDate(coll.lastStudied) : null,
  });
};

// С 0.6.0 (бывший 0.5.8) карточки лежат картой { "<id>": { …карточка, pos } } и пишутся по одной (docs/specs/11-database.md,
// шаг 20): правки с двух устройств в разные карточки сливаются, а не затирают друг друга. Набор-массив
// переводится в карту при первой записи — она последний раз идёт целиком
const collectionToFirestore = (coll: Collection) => ({
  ...metaToFirestore(coll),
  cards: toCardMap(coll.cards.map(cardToFirestore)),
});

// Какие наборы уже лежат картой и на каком месте (pos) в них каждая карточка — по чтению и по своим записям.
// Набора здесь нет (массив из прежних версий или ещё не читали) — запись идёт целиком
const mapSets = new Map<string, Map<string, number>>();
const setKey = (userId: string, collectionId: string) => `${userId}/${collectionId}`;
const rememberPositions = (userId: string, coll: Collection) =>
  mapSets.set(setKey(userId, coll.id), new Map(coll.cards.map((c, i) => [c.id, i])));

// Преобразование из Firestore в Collection. Карточки — массивом или картой, как их разбирает cardsOf
// (docs/specs/11-database.md, шаг 20). userId — запомнить места карточек набора-карты для точечной записи
const firestoreToCollection = (data: any, userId?: string): Collection => {
  if (userId && data.cards && typeof data.cards === 'object' && !Array.isArray(data.cards)) {
    const positions = new Map<string, number>();
    for (const [id, card] of Object.entries(data.cards as Record<string, any>)) {
      positions.set(id, typeof card?.pos === 'number' ? card.pos : 0);
    }
    mapSets.set(setKey(userId, data.id), positions);
  }
  return {
    ...data,
    createdAt: data.createdAt.toDate(),
    lastStudied: data.lastStudied ? data.lastStudied.toDate() : undefined,
    cards: cardsOf(data.cards).map((card: any) => ({
      ...card,
      createdAt: card.createdAt.toDate(),
      srsData: {
        ...card.srsData,
        nextReview: card.srsData.nextReview.toDate(),
        lastReviewed: card.srsData.lastReviewed
          ? card.srsData.lastReviewed.toDate()
          : undefined,
        introducedAt: card.srsData.introducedAt?.toDate?.() ?? undefined
      }
    }))
  };
};

// Получить все коллекции пользователя
export const getUserCollections = async (userId: string): Promise<Collection[]> => {
  const collectionsRef = collection(db, 'users', userId, 'collections');
  const snapshot = await getDocs(collectionsRef);
  
  return snapshot.docs.map(doc => firestoreToCollection(doc.data(), userId));
};

// Наборы из локального кэша Firestore (IndexedDB) — без сети, за десятки миллисекунд.
// Пусто, если на этом устройстве их ещё не загружали
export const getUserCollectionsFromCache = async (userId: string): Promise<Collection[]> => {
  const snapshot = await getDocsFromCache(collection(db, 'users', userId, 'collections'));
  return snapshot.docs.map(doc => firestoreToCollection(doc.data(), userId));
};

// Получить одну коллекцию
export const getUserCollection = async (
  userId: string,
  collectionId: string
): Promise<Collection | null> => {
  const docRef = doc(db, 'users', userId, 'collections', collectionId);
  const docSnap = await getDoc(docRef);
  
  if (docSnap.exists()) {
    return firestoreToCollection(docSnap.data(), userId);
  }
  return null;
};

// Сохранить набор целиком (новый, готовый, по ссылке, восстановление из копии, перевод массива в карту)
export const saveUserCollection = async (
  userId: string,
  coll: Collection
): Promise<void> => {
  const docRef = doc(db, 'users', userId, 'collections', coll.id);
  rememberPositions(userId, coll);
  await setDoc(docRef, collectionToFirestore(coll));
};

// Записать только изменения набора (src/utils/setChanges.ts): изменённые и новые карточки — каждая своим полем
// cards.<id>, удалённые — deleteField, поля набора — по одному. Офлайн updateDoc ложится в кэш и уходит позже
export const saveCollectionChanges = async (userId: string, latest: Collection, changes: SetChanges): Promise<void> => {
  const positions = mapSets.get(setKey(userId, latest.id));
  if (changes.whole || !positions) return saveUserCollection(userId, latest);
  const meta = metaToFirestore(latest);
  const pairs: unknown[] = [];
  for (const key of changes.meta) pairs.push(key, key in meta ? meta[key] : deleteField());
  let nextPos = 0;
  for (const pos of positions.values()) nextPos = Math.max(nextPos, pos + 1);
  const byId = new Map(latest.cards.map((c) => [c.id, c]));
  for (const id of changes.deleted) if (!byId.has(id)) positions.delete(id);
  // Перестановка (docs/specs/15-words-tab.md, 2.2): новые места только у сдвинутых карточек. Место пишется
  // одним полем cards.<id>.pos — правка той же карточки на другом устройстве не затирается
  const moved = changes.order ? placeCards(latest.cards.map((c) => c.id), positions, nextPos) : new Map<string, number>();
  const before = new Map([...moved.keys()].map((id) => [id, positions.get(id)]));
  for (const [id, pos] of moved) positions.set(id, pos);
  for (const id of new Set([...changes.cards, ...changes.deleted, ...moved.keys()])) {
    const card = byId.get(id);
    if (card) {
      // Новая карточка — в конец: так же, как её добавил редактор
      let pos = positions.get(id);
      const known = before.has(id) ? before.get(id) !== undefined : pos !== undefined;
      if (pos === undefined) positions.set(id, (pos = nextPos++));
      // Карточку без записи целиком (её не меняли и она уже в базе) двигаем одним полем места
      if (!changes.cards.has(id) && known) pairs.push(new FieldPath('cards', id, 'pos'), pos);
      else pairs.push(new FieldPath('cards', id), { ...cardToFirestore(card), pos });
    } else {
      positions.delete(id);
      pairs.push(new FieldPath('cards', id), deleteField());
    }
  }
  if (pairs.length === 0) return;
  const [field, value, ...more] = pairs;
  try {
    await updateDoc(doc(db, 'users', userId, 'collections', latest.id), field as string | FieldPath, value, ...more);
  } catch (err) {
    // Отказ: изменения вернутся в очередь (storage.ts), и повтор должен снова записать места — возвращаем
    // прежние, если их не успела поменять следующая запись
    for (const [id, pos] of moved) {
      if (positions.get(id) !== pos) continue;
      const old = before.get(id);
      if (old === undefined) positions.delete(id);
      else positions.set(id, old);
    }
    throw err;
  }
};

// Точечно обновить метаданные коллекции (isFavorite, folderId, ...)
// без перезаписи всего документа с карточками.
// undefined в значении поля = удалить поле из документа.
export const updateUserCollectionFields = async (
  userId: string,
  collectionId: string,
  fields: Partial<Pick<Collection, 'isFavorite' | 'folderId' | 'order' | 'name' | 'language' | 'courseId' | 'lastStudied'>>
): Promise<void> => {
  const docRef = doc(db, 'users', userId, 'collections', collectionId);
  const payload: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    payload[k] = v === undefined ? deleteField() : v;
  }
  await updateDoc(docRef, payload);
};

// Удалить коллекцию
export const deleteUserCollection = async (
  userId: string,
  collectionId: string
): Promise<void> => {
  const docRef = doc(db, 'users', userId, 'collections', collectionId);
  await deleteDoc(docRef);
};

// Синхронизировать все коллекции (из localStorage в Firestore)
export const syncCollectionsToFirestore = async (
  userId: string,
  collections: Collection[]
): Promise<void> => {
  const batch = writeBatch(db);
  
  collections.forEach(coll => {
    const docRef = doc(db, 'users', userId, 'collections', coll.id);
    rememberPositions(userId, coll);
    batch.set(docRef, collectionToFirestore(coll));
  });
  
  await batch.commit();
};

// ── Username: обязательное уникальное поле профиля ──────────────────────────
// Уникальность обеспечивается отдельной коллекцией usernames/{usernameLower},
// где id документа = нормализованное имя, содержимое = { uid }. Firestore не
// умеет unique-constraints нативно, поэтому резервация всегда идёт через
// транзакцию: либо usernames/{new} свободен и мы его занимаем, либо кидаем
// USERNAME_TAKEN.

class UsernameTakenError extends Error {
  constructor() {
    super('USERNAME_TAKEN');
  }
}

// Атомарно переносит резервацию: снимает старую (если была и отличается от
// новой) и создаёт новую. Используется и для ручной смены username в
// профиле, и для авто-бэкфилла у существующих аккаунтов без username.
export const claimUsername = async (
  userId: string,
  newUsername: string,
  previousUsernameLower?: string,
): Promise<void> => {
  const newLower = normalizeUsername(newUsername);
  const newRef = doc(db, 'usernames', newLower);
  const userRef = doc(db, 'users', userId);

  await runTransaction(db, async (tx) => {
    const newSnap = await tx.get(newRef);
    if (newSnap.exists() && newSnap.data().uid !== userId) {
      throw new UsernameTakenError();
    }
    if (previousUsernameLower && previousUsernameLower !== newLower) {
      tx.delete(doc(db, 'usernames', previousUsernameLower));
    }
    tx.set(newRef, { uid: userId });
    tx.set(userRef, { username: newUsername, usernameLower: newLower }, { merge: true });
  });
};

// Профиль нового пользователя — простой записью, без @имени (docs/specs/11-database.md, решение 2026-12-22): имя
// спрятано до соцфункций, тогда человек выберет его сам; реестр usernames остаётся для тех, у кого оно уже есть.
// Раньше профиль создавался транзакцией вместе с именем, AuthContext и DataContext запрашивали его почти
// одновременно, транзакции сталкивались, и в консоли была ошибка 409. Теперь одновременные запросы одного профиля
// получают один ответ, а профиль создаётся один раз
const profileRequests = new Map<string, Promise<Record<string, any>>>();

const loadOrCreateProfile = async (userId: string): Promise<Record<string, any>> => {
  const docRef = doc(db, 'users', userId);
  const docSnap = await getDoc(docRef);
  if (docSnap.exists()) return docSnap.data();

  const profile = {
    createdAt: Timestamp.now(),
    achievements: [],
    studyHistory: [],
    stats: {
      totalCards: 0,
      cardsLearned: 0,
      quizzesTaken: 0,
      flashcardSessions: 0,
      totalStudyTime: 0,
      perfectQuizzes: 0
    },
    photoURL: null,
    displayName: null,
  };
  await setDoc(docRef, profile);
  return profile;
};

// Получить или создать профиль пользователя
export const getUserProfile = (userId: string): Promise<Record<string, any>> => {
  const inFlight = profileRequests.get(userId);
  if (inFlight) return inFlight;
  const request = loadOrCreateProfile(userId).finally(() => profileRequests.delete(userId));
  profileRequests.set(userId, request);
  return request;
};

// Обновить профиль пользователя
export const updateUserProfile = async (userId: string, data: any) => {
  const docRef = doc(db, 'users', userId);
  await setDoc(docRef, data, { merge: true });
};

// Одна настройка обучения (src/prefs/learning.ts). updateDoc с путём `prefs.<ключ>`, а не setDoc: меняет только эту
// настройку — правка с другого устройства в соседнем ключе не затрётся — и не создаёт профиль, если его ещё нет
export const saveLearningPref = async <K extends PrefKey>(userId: string, key: K, value: LearningPrefs[K]) => {
  await updateDoc(doc(db, 'users', userId), { [`prefs.${key}`]: value });
};

// Стереть из аккаунта убранную настройку (цель дня)
export const dropOldLearningPref = async (userId: string) => {
  await updateDoc(doc(db, 'users', userId), { [`prefs.${DROPPED_PREF}`]: deleteField() });
};

// Фиксируем, какую версию Условий и Политики пользователь принял и когда.
// Сначала getUserProfile — он создаёт профиль, если его ещё нет: иначе запись
// одного поля превратила бы пустой документ в «существующий», но неполный профиль.
export const recordLegalAcceptance = async (userId: string, version: string) => {
  await getUserProfile(userId);
  await updateUserProfile(userId, { legalAcceptance: { version, acceptedAt: Timestamp.now() } });
};

// Пробный вход (шаг 16 в docs/specs/06-audit-fixes.md): согласие дано строкой под кнопкой «Попробовать»,
// а метка начала пробы нужна админ-панели — сколько начали без аккаунта и сколько потом сохранили прогресс
export const recordTrialStart = async (userId: string, version: string) => {
  await getUserProfile(userId);
  const now = Timestamp.now();
  await updateUserProfile(userId, { legalAcceptance: { version, acceptedAt: now, via: 'trial' }, trialStartedAt: now });
};

// Удалить все данные пользователя (коллекции + профиль). sessionsCleared — журнал тренировок уже
// удалил сервер (/api/account-cleanup); иначе удаляем сами — правила это разрешают владельцу
export const deleteUserData = async (userId: string, { sessionsCleared = false } = {}): Promise<void> => {
  // Журнал тренировок (users/{uid}/sessions, пишет сервер) — тоже личные данные; удаляем частями,
  // в пакете Firestore не больше 500 операций
  if (!sessionsCleared) {
    const sessions = await getDocs(query(collection(db, 'users', userId, 'sessions')));
    for (let i = 0; i < sessions.docs.length; i += 400) {
      const chunk = writeBatch(db);
      sessions.docs.slice(i, i + 400).forEach(d => chunk.delete(d.ref));
      await chunk.commit();
    }
  }

  const collectionsRef = collection(db, 'users', userId, 'collections');
  const [snapshot, userSnap] = await Promise.all([
    getDocs(query(collectionsRef)),
    getDoc(doc(db, 'users', userId)),
  ]);
  const batch = writeBatch(db);
  snapshot.docs.forEach(d => batch.delete(d.ref));
  batch.delete(doc(db, 'users', userId));
  // Освобождаем зарезервированный username, иначе он остаётся навсегда
  // занятым мёртвым аккаунтом и никто больше не сможет его взять
  const usernameLower = userSnap.data()?.usernameLower;
  if (usernameLower) {
    batch.delete(doc(db, 'usernames', usernameLower));
  }
  await batch.commit();
};

// ── Folders (stored in user profile doc as `folders` array) ─────────────

import { Course, Folder } from '../types';

// Дата из Timestamp, из кэша профиля ({ seconds }) или из строки
const toDate = (v: any): Date =>
  v?.toDate?.() ?? (typeof v?.seconds === 'number' ? new Date(v.seconds * 1000) : v ? new Date(v) : new Date());

export const parseFolders = (raw: unknown): Folder[] =>
  Array.isArray(raw) ? raw.map((f: any) => ({ ...f, createdAt: toDate(f.createdAt) })) : [];

export const getUserFolders = async (userId: string): Promise<Folder[]> => {
  const docRef = doc(db, 'users', userId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return [];
  return parseFolders(snap.data().folders);
};

const serializeFolders = (folders: Folder[]) =>
  folders.map(f => stripUndefined({ ...f, createdAt: Timestamp.fromDate(f.createdAt) }));

export const saveFolders = async (userId: string, folders: Folder[]): Promise<void> => {
  const docRef = doc(db, 'users', userId);
  await setDoc(docRef, { folders: serializeFolders(folders) }, { merge: true });
};

// ── Courses (в профиле: courses, activeCourseId, coursesVersion — docs/specs/01-courses.md) ──

export const parseCourses = (raw: unknown): Course[] =>
  Array.isArray(raw)
    ? raw
        .filter((c: any) => c && typeof c.id === 'string')
        .map((c: any): Course => ({
          id: c.id,
          voice: typeof c.voice === 'string' ? c.voice : c.id,
          addedAt: toDate(c.addedAt),
          ...(typeof c.pickedLevel === 'string' ? { pickedLevel: c.pickedLevel } : {}),
        }))
    : [];

// Пишет только переданные поля; массивы заменяются целиком
export const saveCoursesState = async (
  userId: string,
  data: { courses?: Course[]; activeCourseId?: string | null; folders?: Folder[]; coursesVersion?: number },
): Promise<void> => {
  const payload: Record<string, unknown> = {};
  if (data.courses) {
    payload.courses = data.courses.map(c => ({
      id: c.id,
      voice: c.voice,
      addedAt: Timestamp.fromDate(c.addedAt),
      ...(c.pickedLevel ? { pickedLevel: c.pickedLevel } : {}),
    }));
  }
  if (data.activeCourseId !== undefined) payload.activeCourseId = data.activeCourseId;
  if (data.folders) payload.folders = serializeFolders(data.folders);
  if (data.coursesVersion !== undefined) payload.coursesVersion = data.coursesVersion;
  await setDoc(doc(db, 'users', userId), payload, { merge: true });
};

// ── Daily Game Leaderboard ────────────────────────────────────────────────

export interface GameScore {
  userId: string;
  displayName: string;
  photoURL: string | null;
  score: number;
  wordsFound: number;
  foundPangram: boolean;
  timestamp: Date;
}

export const submitGameScore = async (
  dateKey: string,
  userId: string,
  displayName: string,
  photoURL: string | null,
  score: number,
  wordsFound: number,
  foundPangram: boolean,
): Promise<void> => {
  const docRef = doc(db, 'dailyGame', dateKey, 'scores', userId);
  const existing = await getDoc(docRef);

  // Only update if new score is higher
  if (existing.exists() && existing.data().score >= score) return;

  await setDoc(docRef, {
    userId,
    displayName,
    photoURL: photoURL ?? null,
    score,
    wordsFound,
    foundPangram,
    timestamp: Timestamp.now(),
  });
};

export const getGameLeaderboard = async (
  dateKey: string,
  topN = 20,
): Promise<GameScore[]> => {
  const scoresRef = collection(db, 'dailyGame', dateKey, 'scores');
  const q = query(scoresRef, orderBy('score', 'desc'), limit(topN));
  const snapshot = await getDocs(q);

  return snapshot.docs.map(d => {
    const data = d.data();
    return {
      userId: data.userId,
      displayName: data.displayName,
      photoURL: data.photoURL,
      score: data.score,
      wordsFound: data.wordsFound,
      foundPangram: data.foundPangram,
      timestamp: data.timestamp.toDate(),
    };
  });
};

export const getMyGameScore = async (
  dateKey: string,
  userId: string,
): Promise<GameScore | null> => {
  const docRef = doc(db, 'dailyGame', dateKey, 'scores', userId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    userId: data.userId,
    displayName: data.displayName,
    photoURL: data.photoURL,
    score: data.score,
    wordsFound: data.wordsFound,
    foundPangram: data.foundPangram,
    timestamp: data.timestamp.toDate(),
  };
};

