import type { Card, Collection, CollectionPreset, Folder, SRSData } from "../types";

// Резервная копия наборов (шаг 19 в docs/specs/06-audit-fixes.md). Раньше восстановление теряло курс, папку,
// избранное, связь с готовым набором и счётчики карточек, а набор с тем же id молча заменялся урезанной версией.
// Теперь копия хранит каждое поле набора и карточки и папки, а что делать с набором, который уже есть, —
// решает человек (planRestore).
//
// Формат 2: { kolo: "backup", version: 2, exportedAt, folders, collections }. Файлы формата 1 (массив наборов или
// один набор — так раньше выгружали копию и отдельный набор) читаются тоже: в них уже были все поля, их терял
// только разбор.

export const BACKUP_VERSION = 2;

export interface BackupFile {
  kolo: "backup";
  version: number;
  exportedAt: string;
  folders: Folder[];
  collections: Collection[];
}

export interface Backup {
  folders: Folder[];
  collections: Collection[];
}

export class BackupError extends Error {
  constructor() {
    super("NOT_A_KOLO_BACKUP");
  }
}

// Папки — только те, где лежат наборы копии: при выгрузке одного набора чужие папки в файл не идут
export function buildBackup(collections: Collection[], folders: Folder[], now = new Date()): string {
  const used = new Set(collections.map((c) => c.folderId).filter(Boolean));
  const file: BackupFile = {
    kolo: "backup",
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    folders: folders.filter((f) => used.has(f.id)),
    collections,
  };
  return JSON.stringify(file, null, 2);
}

// ── Разбор: каждое поле — с проверкой типа, лишнее из файла в базу не попадает

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

// Дата из JSON — строка ISO; Firestore-подобный { seconds } тоже понимаем. Негодная — undefined
function date(v: unknown): Date | undefined {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v;
  if (typeof v === "string" || typeof v === "number") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  if (isObj(v) && typeof v.seconds === "number") return new Date(v.seconds * 1000);
  return undefined;
}

// Необязательные поля пишем, только если они есть: undefined в объекте сломал бы сравнение и запись в базу
function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined) {
  if (value !== undefined) target[key] = value;
}

function parseSrs(raw: unknown, now: Date): SRSData {
  const r = isObj(raw) ? raw : {};
  const srs: SRSData = {
    easinessFactor: num(r.easinessFactor) ?? 2.5,
    interval: num(r.interval) ?? 0,
    repetitions: num(r.repetitions) ?? 0,
    nextReview: date(r.nextReview) ?? now,
  };
  put(srs, "lastReviewed", date(r.lastReviewed));
  put(srs, "totalReviews", num(r.totalReviews));
  put(srs, "correctReviews", num(r.correctReviews));
  put(srs, "introducedAt", date(r.introducedAt));
  return srs;
}

function parseCard(raw: unknown, now: Date): Card {
  const r = isObj(raw) ? raw : {};
  const card: Card = {
    id: str(r.id) || crypto.randomUUID(),
    word: str(r.word) ?? "",
    translation: str(r.translation) ?? "",
    explanation: str(r.explanation) ?? "",
    example: str(r.example) ?? "",
    partOfSpeech: str(r.partOfSpeech) ?? "",
    srsData: parseSrs(r.srsData, now),
    createdAt: date(r.createdAt) ?? now,
  };
  put(card, "explanationNative", str(r.explanationNative));
  put(card, "presetCardId", str(r.presetCardId));
  return card;
}

function parsePreset(raw: unknown): CollectionPreset | undefined {
  if (!isObj(raw)) return undefined;
  const id = str(raw.id);
  const version = num(raw.version);
  const lang = str(raw.lang);
  return id && version !== undefined && lang ? { id, version, lang } : undefined;
}

const isCollection = (v: unknown): v is Raw => isObj(v) && typeof v.name === "string" && Array.isArray(v.cards);

function parseCollection(raw: Raw, now: Date): Collection {
  const coll: Collection = {
    id: str(raw.id) || crypto.randomUUID(),
    name: raw.name as string,
    // Старые копии без языка — из времён, когда Kolo учил только норвежский
    language: str(raw.language) || "nb-NO",
    cards: (raw.cards as unknown[]).map((c) => parseCard(c, now)),
    createdAt: date(raw.createdAt) ?? now,
  };
  put(coll, "lastStudied", date(raw.lastStudied));
  if (raw.isFavorite === true) coll.isFavorite = true;
  put(coll, "order", num(raw.order));
  put(coll, "folderId", str(raw.folderId));
  put(coll, "courseId", str(raw.courseId));
  put(coll, "preset", parsePreset(raw.preset));
  put(coll, "sharedFrom", str(raw.sharedFrom));
  return coll;
}

function parseFolder(raw: unknown, now: Date): Folder | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const name = str(raw.name);
  if (!id || !name) return null;
  const folder: Folder = { id, name, color: str(raw.color) ?? "", createdAt: date(raw.createdAt) ?? now };
  put(folder, "courseId", str(raw.courseId));
  return folder;
}

// Файл → наборы и папки. Не копия Kolo — BackupError
export function parseBackup(json: string, now = new Date()): Backup {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new BackupError();
  }
  let rawCollections: unknown[];
  let rawFolders: unknown[] = [];
  if (isObj(data) && data.kolo === "backup" && Array.isArray(data.collections)) {
    rawCollections = data.collections;
    if (Array.isArray(data.folders)) rawFolders = data.folders;
  } else if (Array.isArray(data)) {
    rawCollections = data;
  } else if (isCollection(data)) {
    rawCollections = [data];
  } else {
    throw new BackupError();
  }
  if (rawCollections.length === 0 || !rawCollections.every(isCollection)) throw new BackupError();
  return {
    collections: rawCollections.map((c) => parseCollection(c as Raw, now)),
    folders: rawFolders.map((f) => parseFolder(f, now)).filter((f): f is Folder => f !== null),
  };
}

// ── Восстановление

// add — наборы, которых нет, добавляются, а те, что есть, — копией с новым id; replace — те, что есть,
// заменяются версией из файла (после подтверждения)
export type RestoreMode = "add" | "replace";

export interface RestorePlan {
  collections: Collection[]; // что записать
  folders: Folder[]; // папки, которых у человека ещё нет
}

// Наборы копии, которые уже есть у человека, — о них спрашиваем
export function restoreConflicts(backup: Backup, existingIds: Iterable<string>): Collection[] {
  const have = new Set(existingIds);
  return backup.collections.filter((c) => have.has(c.id));
}

export function planRestore(
  backup: Backup,
  existing: { collectionIds: Iterable<string>; folderIds: Iterable<string> },
  mode: RestoreMode,
  copyName: (name: string) => string,
  newId: () => string = () => crypto.randomUUID(),
): RestorePlan {
  const have = new Set(existing.collectionIds);
  const seen = new Set<string>();
  const collections = backup.collections.map((c) => {
    // Один id дважды в файле — второй всегда копией, иначе он затёр бы первый
    const clash = (have.has(c.id) && mode === "add") || seen.has(c.id);
    seen.add(c.id);
    return clash ? { ...c, id: newId(), name: copyName(c.name) } : c;
  });
  const folderIds = new Set(existing.folderIds);
  const folders = backup.folders.filter((f) => !folderIds.has(f.id) && collections.some((c) => c.folderId === f.id));
  return { collections, folders };
}
